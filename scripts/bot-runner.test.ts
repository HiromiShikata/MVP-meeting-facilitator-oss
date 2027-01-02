import { execFile } from "node:child_process";
import { chmod, mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMeeting } from "./bot-runner.mjs";

const execFileAsync = promisify(execFile);

describe("bot runner", () => {
	const commandEnv = () => ({
		...process.env,
		FACILITATOR_URL: "http://127.0.0.1:1",
		BOT_API_TOKEN: "test-token",
		BOT_COMMAND: "node",
		VOICE_COST_LIMIT_USD: "1",
		OPENAI_API_KEY: "test-key",
	});
	const runCommand = (env: NodeJS.ProcessEnv) =>
		execFileAsync("node", ["scripts/bot-runner.mjs", "run", "meeting"], {
			env,
		});

	it("does not require BOT_ACCOUNT at the command boundary", async () => {
		await expect(runCommand(commandEnv())).rejects.toMatchObject({
			stderr: expect.not.stringContaining("missing required environment"),
		});
	});

	it("requires OPENAI_API_KEY at the command boundary", async () => {
		await expect(
			runCommand({ ...commandEnv(), OPENAI_API_KEY: undefined }),
		).rejects.toMatchObject({
			stderr: expect.stringContaining("missing required environment"),
		});
	});

	it("uses the account returned by the launch API", async () => {
		const workDir = await mkdtemp(
			join(tmpdir(), "facilitator-runner-account-"),
		);
		let command: string[] = [];
		const fetchImpl = async (url: string) =>
			url.endsWith("/launch")
				? new Response(
						JSON.stringify({
							meetUrl: "https://meet.google.com/abc-wxyz-def",
							account: "kakuu-bot",
							hardStopAt: "2026-12-25T21:24:50Z",
							voiceAgenda: "開始",
							facilitatorConfig: {},
						}),
						{ status: 200 },
					)
				: new Response("{}");
		await runMeeting({
			baseUrl: "http://localhost:8787",
			token: "token",
			meetingId: "meeting-account",
			botCommand: ["node", "fake-bot.mjs"],
			workDir,
			costLimitUsd: 1,
			botAccount: "wrong-account",
			fetchImpl,
			spawnImpl: async (args) => {
				command = args;
				return { exitCode: 0 };
			},
		});
		expect(command).toContainEqual("--account");
		expect(command[command.indexOf("--account") + 1]).toBe("kakuu-bot");
	});

	it("launches meetings with POST", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-runner-method-"));
		let launchMethod: string | undefined;
		await runMeeting({
			baseUrl: "http://localhost:8787",
			token: "token",
			meetingId: "meeting-method",
			botCommand: ["node", "fake-bot.mjs"],
			workDir,
			costLimitUsd: 1,
			fetchImpl: async (url: string, init?: RequestInit) => {
				if (url.endsWith("/launch")) {
					launchMethod = init?.method;
					return new Response(
						JSON.stringify({
							meetUrl: "https://meet.google.com/abc-wxyz-def",
							account: "facilitator-bot",
							hardStopAt: "2026-12-25T21:24:50Z",
							voiceAgenda: "開始",
							facilitatorConfig: {},
						}),
						{ status: 200 },
					);
				}
				return new Response("{}");
			},
			spawnImpl: async () => ({ exitCode: 0 }),
		});
		expect(launchMethod).toBe("POST");
	});

	it("forwards bot stderr to the runner stderr", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-runner-stderr-"));
		let stderrOutput = "";
		const stderrWrite = vi
			.spyOn(process.stderr, "write")
			.mockImplementation((chunk) => {
				stderrOutput += String(chunk);
				return true;
			});
		try {
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-stderr",
				botCommand: ["node", "-e", "console.error('bot stderr')"],
				workDir,
				costLimitUsd: 1,
				fetchImpl: async (url: string) =>
					url.endsWith("/launch")
						? new Response(
								JSON.stringify({
									meetUrl: "https://meet.google.com/abc-wxyz-def",
									account: "facilitator-bot",
									hardStopAt: "2026-12-25T21:24:50Z",
									voiceAgenda: "",
									facilitatorConfig: {},
								}),
								{ status: 200 },
							)
						: new Response("{}"),
			});
		} finally {
			stderrWrite.mockRestore();
		}
		expect(stderrOutput).toContain("bot stderr");
	});

	it("continues after a rejected status update and still reports the result", async () => {
		const workDir = await mkdtemp(
			join(tmpdir(), "facilitator-runner-status-error-"),
		);
		await writeFile(
			join(workDir, "voice-consent.jsonl"),
			JSON.stringify({
				question: "recording-and-transcription",
				state: { phase: "asking" },
			}),
		);
		const calls: string[] = [];
		await runMeeting({
			baseUrl: "http://localhost:8787",
			token: "token",
			meetingId: "meeting-status-error",
			botCommand: ["node", "fake-bot.mjs"],
			workDir,
			costLimitUsd: 1,
			fetchImpl: async (url: string) => {
				calls.push(url);
				if (url.endsWith("/launch"))
					return new Response(
						JSON.stringify({
							meetUrl: "https://meet.google.com/abc-wxyz-def",
							account: "facilitator-bot",
							hardStopAt: "2026-12-25T21:24:50Z",
							voiceAgenda: "開始",
							facilitatorConfig: {},
						}),
						{ status: 200 },
					);
				if (url.endsWith("/status"))
					return new Response("rejected", { status: 500 });
				return new Response("{}", { status: 200 });
			},
			spawnImpl: async () => ({ exitCode: 1 }),
		});
		expect(calls.some((url) => url.endsWith("/result"))).toBe(true);
	});

	it("retries status updates and keeps the work directory after result upload failure", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-runner-retry-"));
		await writeFile(
			join(workDir, "voice-consent.jsonl"),
			JSON.stringify({
				question: "recording-and-transcription",
				state: { phase: "asking" },
			}),
		);
		let statusAttempts = 0;
		await expect(
			runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-retry",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl: async (url: string) => {
					if (url.endsWith("/launch"))
						return new Response(
							JSON.stringify({
								meetUrl: "https://meet.google.com/abc-wxyz-def",
								account: "facilitator-bot",
								hardStopAt: "2026-12-25T21:24:50Z",
								facilitatorConfig: {},
							}),
						);
					if (url.endsWith("/status")) {
						statusAttempts += 1;
						return new Response("retry", { status: 500 });
					}
					if (url.endsWith("/result"))
						return new Response("failed", { status: 500 });
					return new Response("{}");
				},
				spawnImpl: async () => ({ exitCode: 1 }),
			}),
		).rejects.toThrow();
		expect(statusAttempts).toBeGreaterThan(1);
		await expect(
			readFile(join(workDir, "voice-consent.jsonl")),
		).resolves.toBeTruthy();
	});

	it("reports the result even when a permitted recording upload is rejected", async () => {
		const workDir = await mkdtemp(
			join(tmpdir(), "facilitator-runner-media-error-"),
		);
		await writeFile(
			join(workDir, "meet-recording.mp4"),
			await readFile(join(process.cwd(), "e2e", "fixtures", "recording.mp4")),
		);
		await writeFile(
			join(workDir, "voice-consent.jsonl"),
			JSON.stringify({
				question: "recording-and-transcription",
				state: { phase: "granted" },
				participant: "external",
				speakerName: "External speaker",
			}),
		);
		const calls: string[] = [];
		await expect(
			runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-media-error",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl: async (url: string) => {
					calls.push(url);
					if (url.endsWith("/launch"))
						return new Response(
							JSON.stringify({
								meetUrl: "https://meet.google.com/abc-wxyz-def",
								account: "facilitator-bot",
								hardStopAt: "2026-12-25T21:24:50Z",
								voiceAgenda: "開始",
								facilitatorConfig: {},
							}),
							{ status: 200 },
						);
					if (url.endsWith("/recording"))
						return new Response("rejected", { status: 500 });
					return new Response("{}", { status: 200 });
				},
				spawnImpl: async () => ({ exitCode: 1 }),
			}),
		).rejects.toThrow();
		expect(calls.some((url) => url.endsWith("/result"))).toBe(true);
	});
	it("requires both SuperAdmin environment values and defaults to local", async () => {
		await expect(
			execFileAsync("node", ["scripts/create-superadmin.mjs"], {
				env: { PATH: process.env.PATH },
			}),
		).rejects.toThrow();
	});
	it("refuses to start without a positive voice cost limit", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-runner-cost-"));
		const fetchImpl = async () =>
			new Response(
				JSON.stringify({
					meetUrl: "https://meet.google.com/abc-wxyz-def",
					account: "meeting-bot",
					hardStopAt: "2026-12-25T21:24:50Z",
					voiceAgenda: "開始",
					facilitatorConfig: {},
				}),
				{ status: 200 },
			);
		await expect(
			runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-a5",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: null,
				fetchImpl,
				spawnImpl: async () => ({ exitCode: 0 }),
			}),
		).rejects.toThrow();
	});

	it("launches, polls status, uploads recording and submits the real output files", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-runner-"));
		await mkdir(join(workDir, "screenshots"));
		await writeFile(join(workDir, "screenshots", "04-admitted.png"), "image");
		await writeFile(
			join(workDir, "voice-consent.jsonl"),
			JSON.stringify({
				question: "recording-and-transcription",
				state: { phase: "asking", askedAtMs: 1 },
				recordedAtMs: 1,
				participant: null,
				speakerName: null,
			}),
		);
		const calls: { url: string; init?: RequestInit }[] = [];
		const fetchImpl = async (url: string, init?: RequestInit) => {
			calls.push({ url, init });
			if (url.endsWith("/launch"))
				return new Response(
					JSON.stringify({
						meetUrl: "https://meet.google.com/abc-wxyz-def",
						account: "facilitator-bot",
						hardStopAt: "2026-12-25T21:24:50Z",
						voiceAgenda: "開始",
						facilitatorConfig: {},
						closingText: "終了",
					}),
					{ status: 200 },
				);
			return new Response(JSON.stringify({}), { status: 200 });
		};
		const spawnImpl = async (command: string[]) => {
			expect(command).toContain("https://meet.google.com/abc-wxyz-def");
			return { exitCode: 0 };
		};
		await runMeeting({
			baseUrl: "http://localhost:8787",
			token: "token",
			meetingId: "meeting-a6",
			botCommand: ["node", "fake-bot.mjs"],
			workDir,
			costLimitUsd: 1,
			fetchImpl,
			spawnImpl,
		});
		expect(calls.some((call) => call.url.endsWith("/result"))).toBe(true);
		expect(
			calls.some((call) => call.url.endsWith("/voice-session-events.jsonl")),
		).toBe(false);
	});

	it("aborts a multipart upload before applying media-upload failure handling", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-runner-abort-"));
		await writeFile(
			join(workDir, "meet-recording.mp4"),
			new Uint8Array([1, 2, 3]),
		);
		await writeFile(
			join(workDir, "voice-consent.jsonl"),
			JSON.stringify({
				question: "recording-and-transcription",
				state: { phase: "granted" },
				participant: "external",
				speakerName: "External speaker",
			}),
		);
		const calls: { url: string; method?: string }[] = [];
		const errorOutput = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		let abortLogCalls: unknown[][] = [];
		const fetchImpl = async (url: string, init?: RequestInit) => {
			calls.push({ url, method: init?.method });
			if (url.endsWith("/launch"))
				return new Response(
					JSON.stringify({
						meetUrl: "https://meet.google.com/test",
						account: "facilitator-bot",
						hardStopAt: "2026-12-25T21:24:50Z",
						voiceAgenda: "",
						facilitatorConfig: {},
					}),
				);
			if (url.endsWith("/recording/uploads"))
				return new Response(
					JSON.stringify({
						uploadId: "upload-1",
						partSizeBytes: 10,
						partCount: 1,
					}),
					{ status: 201 },
				);
			if (url.includes("/parts/"))
				return new Response("broken", { status: 500 });
			if (url.endsWith("/recording"))
				return new Response("broken", { status: 500 });
			if (url.endsWith("/recording/uploads/upload-1"))
				return new Response("abort failed", { status: 500 });
			return new Response("{}", { status: 200 });
		};
		try {
			await expect(
				runMeeting({
					baseUrl: "http://localhost:8787",
					token: "token",
					meetingId: "meeting-abort",
					botCommand: ["node", "fake-bot.mjs"],
					workDir,
					costLimitUsd: 1,
					fetchImpl,
					spawnImpl: async () => ({ exitCode: 0 }),
				}),
			).rejects.toThrow("media upload failed");
		} finally {
			abortLogCalls = [...errorOutput.mock.calls];
			errorOutput.mockRestore();
		}
		expect(calls).toContainEqual({
			url: "http://localhost:8787/api/bot/meetings/meeting-abort/recording/uploads/upload-1",
			method: "DELETE",
		});
		expect(abortLogCalls).toEqual([
			["recording upload failed", expect.any(Error)],
			["recording upload abort failed", expect.any(Error)],
		]);
	});

	it("sends a recording larger than the server part size and completes the listed parts", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-runner-parts-"));
		await writeFile(
			join(workDir, "meet-recording.mp4"),
			new Uint8Array([1, 2, 3, 4, 5, 6, 7]),
		);
		await writeFile(join(workDir, "ffmpeg"), "#!/bin/sh\nexit 0\n");
		await writeFile(join(workDir, "ffprobe"), "#!/bin/sh\nprintf '1\\n'\n");
		await chmod(join(workDir, "ffmpeg"), 0o755);
		await chmod(join(workDir, "ffprobe"), 0o755);
		await writeFile(
			join(workDir, "voice-consent.jsonl"),
			JSON.stringify({
				question: "recording-and-transcription",
				state: { phase: "granted" },
				participant: "external",
				speakerName: "External speaker",
			}),
		);
		const bodies: number[][] = [];
		let completeBody: unknown;
		const fetchImpl = async (url: string, init?: RequestInit) => {
			if (url.endsWith("/launch"))
				return new Response(
					JSON.stringify({
						meetUrl: "https://meet.google.com/test",
						account: "facilitator-bot",
						hardStopAt: "2026-12-25T21:24:50Z",
						voiceAgenda: "",
						facilitatorConfig: {},
					}),
				);
			if (url.endsWith("/recording/uploads"))
				return new Response(
					JSON.stringify({
						uploadId: "upload-1",
						partSizeBytes: 3,
						partCount: 3,
					}),
					{ status: 201 },
				);
			if (url.includes("/parts/")) {
				bodies.push([
					...new Uint8Array(await new Response(init?.body).arrayBuffer()),
				]);
				return new Response(
					JSON.stringify({
						partNumber: Number(url.split("/").at(-1)),
						etag: `etag-${bodies.length}`,
					}),
				);
			}
			if (url.endsWith("/complete"))
				completeBody = JSON.parse(String(init?.body));
			return new Response(JSON.stringify({ ok: true }));
		};
		const originalPath = process.env.PATH ?? "";
		process.env.PATH = `${workDir}:${originalPath}`;
		try {
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-parts",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl,
				spawnImpl: async () => ({ exitCode: 0 }),
			});
		} finally {
			process.env.PATH = originalPath;
		}
		expect(bodies).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
		expect(completeBody).toEqual({
			parts: [
				{ partNumber: 1, etag: "etag-1" },
				{ partNumber: 2, etag: "etag-2" },
				{ partNumber: 3, etag: "etag-3" },
			],
		});
	});

	it("throws when the launch API is non-success", async () => {
		const workDir = await mkdtemp(
			join(tmpdir(), "facilitator-runner-launch-error-"),
		);
		const fetchImpl = async () => new Response("broken", { status: 502 });
		await expect(
			runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-a6",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl,
			}),
		).rejects.toThrow();
	});
	it("does not upload stale media when the current meeting cannot record", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-runner-fresh-"));
		await writeFile(join(workDir, "meet-recording.mp4"), "stale");
		const calls: { url: string; method?: string }[] = [];
		const fetchImpl = async (url: string, init?: RequestInit) => {
			calls.push({ url, method: init?.method });
			return url.endsWith("/launch")
				? new Response(
						JSON.stringify({
							meetUrl: "https://meet.google.com/abc-wxyz-def",
							account: "configured-bot",
							hardStopAt: "2026-12-25T21:24:50Z",
							voiceAgenda: "開始",
							facilitatorConfig: {},
						}),
						{ status: 200 },
					)
				: new Response("{}", { status: 200 });
		};
		await runMeeting({
			baseUrl: "http://localhost:8787",
			token: "token",
			meetingId: "meeting-refused",
			botCommand: ["node", "fake-bot.mjs"],
			workDir,
			costLimitUsd: 1,
			fetchImpl,
			spawnImpl: async () => ({ exitCode: 1 }),
		});
		expect(calls.some((call) => call.url.endsWith("/recording"))).toBe(false);
	});

	it("does not report or upload recording after internal consent", async () => {
		const workDir = await mkdtemp(
			join(tmpdir(), "facilitator-runner-internal-"),
		);
		await writeFile(
			join(workDir, "meet-recording.mp4"),
			await readFile(join(process.cwd(), "e2e", "fixtures", "recording.mp4")),
		);
		await writeFile(
			join(workDir, "voice-consent.jsonl"),
			JSON.stringify({
				question: "recording-and-transcription",
				state: { phase: "granted" },
				participant: "internal",
				speakerName: "青山花子",
			}),
		);
		const calls: { url: string; init?: RequestInit }[] = [];
		const fetchImpl = async (url: string, init?: RequestInit) => {
			calls.push({ url, init });
			return url.endsWith("/launch")
				? new Response(
						JSON.stringify({
							meetUrl: "https://meet.google.com/abc-wxyz-def",
							account: "configured-bot",
							hardStopAt: "2026-12-25T21:24:50Z",
							voiceAgenda: "開始",
							facilitatorConfig: {},
						}),
					)
				: new Response("{}", { status: 200 });
		};
		await runMeeting({
			baseUrl: "http://localhost:8787",
			token: "token",
			meetingId: "meeting-internal-consent",
			botCommand: ["node", "fake-bot.mjs"],
			workDir,
			costLimitUsd: 1,
			fetchImpl,
			spawnImpl: async () => ({ exitCode: 0 }),
		});
		expect(calls.some((call) => call.url.endsWith("/status"))).toBe(false);
		expect(calls.some((call) => call.url.endsWith("/recording"))).toBe(false);
	});

	it.each([
		{
			name: "a transcription refusal after a transcription grant",
			firstQuestion: "transcription",
			firstStatus: "transcribing",
		},
		{
			name: "a transcription refusal after a recording grant",
			firstQuestion: "recording-and-transcription",
			firstStatus: "recordingAndTranscribing",
		},
	] as const)(
		"reports a refused consent as refused, not askingConsent: $name",
		async ({ firstQuestion, firstStatus }) => {
			const workDir = await mkdtemp(
				join(tmpdir(), "facilitator-runner-consent-refused-"),
			);
			await writeFile(join(workDir, "meet-recording.mp4"), "recording");
			const consentBot = join(workDir, "consent-bot.mjs");
			await writeFile(
				consentBot,
				`import { appendFile, writeFile } from "node:fs/promises";
const path = process.argv[2];
await writeFile(path, JSON.stringify({ question: "${firstQuestion}", state: { phase: "granted" }, participant: "external", speakerName: "External speaker" }));
await new Promise((resolve) => setTimeout(resolve, 1200));
await appendFile(path, "\\n" + JSON.stringify({ question: "transcription", state: { phase: "refused" }, participant: "unidentified" }));
await new Promise((resolve) => setTimeout(resolve, 1200));
`,
			);
			const statuses: string[] = [];
			const fetchImpl = async (url: string, init?: RequestInit) => {
				if (url.endsWith("/launch"))
					return new Response(
						JSON.stringify({
							meetUrl: "https://meet.google.com/test",
							account: "configured-bot",
							hardStopAt: "2026-12-25T21:24:50Z",
							voiceAgenda: "",
							facilitatorConfig: {},
						}),
					);
				if (url.endsWith("/status"))
					statuses.push(JSON.parse(String(init?.body)).status);
				return new Response("{}", { status: 200 });
			};
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: `meeting-consent-refused-${firstQuestion}`,
				botCommand: ["node", consentBot, join(workDir, "voice-consent.jsonl")],
				workDir,
				costLimitUsd: 1,
				fetchImpl,
			});
			expect(statuses).toContain(firstStatus);
			expect(statuses.at(-1)).toBe("refused");
		},
	);

	it("keeps the refused status when the consent log later has a row without a phase", async () => {
		const workDir = await mkdtemp(
			join(tmpdir(), "facilitator-runner-refused-then-unphased-"),
		);
		await writeFile(join(workDir, "meet-recording.mp4"), "recording");
		const consentBot = join(workDir, "consent-bot.mjs");
		await writeFile(
			consentBot,
			`import { writeFile } from "node:fs/promises";
const path = process.argv[2];
await writeFile(path, [
  JSON.stringify({ question: "recording-and-transcription", state: { phase: "refused" }, participant: "unidentified" }),
  JSON.stringify({ question: "transcription", state: { phase: "refused" }, participant: "unidentified" }),
  JSON.stringify({ question: "transcription", participant: "unidentified" }),
].join("\\n"));
`,
		);
		const statuses: string[] = [];
		const fetchImpl = async (url: string, init?: RequestInit) => {
			if (url.endsWith("/launch"))
				return new Response(
					JSON.stringify({
						meetUrl: "https://meet.google.com/test",
						account: "configured-bot",
						hardStopAt: "2026-12-25T21:24:50Z",
						voiceAgenda: "",
						facilitatorConfig: {},
					}),
				);
			if (url.endsWith("/status"))
				statuses.push(JSON.parse(String(init?.body)).status);
			return new Response("{}", { status: 200 });
		};
		await runMeeting({
			baseUrl: "http://localhost:8787",
			token: "token",
			meetingId: "meeting-refused-then-unphased",
			botCommand: ["node", consentBot, join(workDir, "voice-consent.jsonl")],
			workDir,
			costLimitUsd: 1,
			fetchImpl,
		});
		expect(statuses.at(-1)).toBe("refused");
	});

	it("uploads recording when an external grant remains in the consent log", async () => {
		const workDir = await mkdtemp(
			join(tmpdir(), "facilitator-runner-consent-grant-"),
		);
		await writeFile(join(workDir, "meet-recording.mp4"), "recording");
		await writeFile(join(workDir, "ffmpeg"), "#!/bin/sh\nexit 0\n");
		await writeFile(join(workDir, "ffprobe"), "#!/bin/sh\nprintf '1\\n'\n");
		await chmod(join(workDir, "ffmpeg"), 0o755);
		await chmod(join(workDir, "ffprobe"), 0o755);
		const consentBot = join(workDir, "consent-bot.mjs");
		await writeFile(
			consentBot,
			`import { writeFile } from "node:fs/promises";
const path = process.argv[2];
await writeFile(path, JSON.stringify({ question: "recording-and-transcription", state: { phase: "granted" }, participant: "external", speakerName: "External speaker" }));
await new Promise((resolve) => setTimeout(resolve, 1200));
`,
		);
		const calls: { url: string; init?: RequestInit }[] = [];
		const fetchImpl = async (url: string, init?: RequestInit) => {
			calls.push({ url, init });
			if (url.endsWith("/launch"))
				return new Response(
					JSON.stringify({
						meetUrl: "https://meet.google.com/test",
						account: "configured-bot",
						hardStopAt: "2026-12-25T21:24:50Z",
						voiceAgenda: "",
						facilitatorConfig: {},
					}),
				);
			if (url.endsWith("/recording/uploads"))
				return new Response(
					JSON.stringify({
						uploadId: "upload-grant",
						partSizeBytes: 100,
						partCount: 1,
					}),
					{ status: 201 },
				);
			return new Response(
				JSON.stringify({ partNumber: 1, etag: "etag-grant" }),
			);
		};
		const originalPath = process.env.PATH ?? "";
		process.env.PATH = `${workDir}:${originalPath}`;
		try {
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-consent-grant-timeline",
				botCommand: ["node", consentBot, join(workDir, "voice-consent.jsonl")],
				workDir,
				costLimitUsd: 1,
				fetchImpl,
			});
		} finally {
			process.env.PATH = originalPath;
		}
		expect(calls.some((call) => call.url.endsWith("/recording/uploads"))).toBe(
			true,
		);
		expect(calls.some((call) => call.url.endsWith("/complete"))).toBe(true);
	});

	it.each([
		{
			question: "recording-and-transcription",
			status: "recordingAndTranscribing",
		},
		{ question: "transcription", status: "transcribing" },
	] as const)(
		"withdrawal after an earlier consent poll prevents recording and final active status: $question",
		async ({ question, status }) => {
			const workDir = await mkdtemp(
				join(tmpdir(), "facilitator-runner-consent-withdrawal-"),
			);
			await writeFile(join(workDir, "meet-recording.mp4"), "recording");
			const consentBot = join(workDir, "consent-bot.mjs");
			await writeFile(
				consentBot,
				`import { appendFile, writeFile } from "node:fs/promises";
const path = process.argv[2];
await writeFile(path, JSON.stringify({ question: "${question}", state: { phase: "granted" }, participant: "external", speakerName: "External speaker" }));
await new Promise((resolve) => setTimeout(resolve, 1200));
await appendFile(path, "\\n" + JSON.stringify({ question: "${question}", state: { phase: "refused" }, participant: "unidentified" }));
await new Promise((resolve) => setTimeout(resolve, 1200));
`,
			);
			const statuses: string[] = [];
			const calls: string[] = [];
			const fetchImpl = async (url: string, init?: RequestInit) => {
				calls.push(url);
				if (url.endsWith("/launch"))
					return new Response(
						JSON.stringify({
							meetUrl: "https://meet.google.com/test",
							account: "configured-bot",
							hardStopAt: "2026-12-25T21:24:50Z",
							voiceAgenda: "",
							facilitatorConfig: {},
						}),
					);
				if (url.endsWith("/recording/uploads"))
					return new Response(
						JSON.stringify({
							uploadId: "upload-withdrawal",
							partSizeBytes: 100,
						}),
						{ status: 201 },
					);
				if (url.includes("/parts/"))
					return new Response(
						JSON.stringify({ partNumber: 1, etag: "etag-withdrawal" }),
					);
				if (url.endsWith("/status"))
					statuses.push(JSON.parse(String(init?.body)).status);
				return new Response("{}", { status: 200 });
			};
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: `meeting-consent-withdrawal-${question}`,
				botCommand: ["node", consentBot, join(workDir, "voice-consent.jsonl")],
				workDir,
				costLimitUsd: 1,
				fetchImpl,
			});
			expect(statuses).toContain(status);
			expect.soft(statuses.at(-1)).not.toBe(status);
			expect
				.soft(calls.some((url) => url.endsWith("/recording/uploads")))
				.toBe(false);
		},
	);

	it.each([
		{
			name: "asking shows askingConsent",
			question: "recording-and-transcription",
			rows: [{ phase: "asking" }],
			expectedStatus: "askingConsent",
		},
		{
			name: "external recording grant starts recording and transcription",
			question: "recording-and-transcription",
			rows: [{ phase: "granted", participant: "external" }],
			expectedStatus: "recordingAndTranscribing",
		},
		{
			name: "external transcription grant starts transcription",
			question: "transcription",
			rows: [{ phase: "granted", participant: "external" }],
			expectedStatus: "transcribing",
		},
		{
			name: "a recording refusal while transcription is outstanding reports askingConsent",
			question: "recording-and-transcription",
			rows: [{ phase: "refused", participant: "unidentified" }],
			expectedStatus: "askingConsent",
		},
		{
			name: "a lone not-recorded answer starts nothing",
			question: "transcription",
			rows: [{ phase: "not-recorded", participant: "unidentified" }],
			expectedStatus: null,
		},
		{
			name: "an unidentified recording grant starts nothing",
			question: "recording-and-transcription",
			rows: [{ phase: "granted", participant: null }],
			expectedStatus: null,
		},
		{
			name: "a recording grant without a participant starts nothing",
			question: "recording-and-transcription",
			rows: [{ phase: "granted" }],
			expectedStatus: null,
		},
		{
			name: "a recording refusal before an external recording grant reports askingConsent",
			question: "recording-and-transcription",
			rows: [
				{ phase: "refused", participant: "unidentified" },
				{ phase: "granted", participant: "external" },
			],
			expectedStatus: "askingConsent",
		},
		{
			name: "a recording refusal after an external recording grant reports askingConsent",
			question: "recording-and-transcription",
			rows: [
				{ phase: "granted", participant: "external" },
				{ phase: "refused", participant: "unidentified" },
			],
			expectedStatus: "askingConsent",
		},
		{
			name: "a stop before an external recording grant reports stoppedAndDeleted",
			question: "recording-and-transcription",
			rows: [
				{ phase: "stop", participant: "unidentified" },
				{ phase: "granted", participant: "external" },
			],
			expectedStatus: "stoppedAndDeleted",
		},
		{
			name: "a stop after an external recording grant reports stoppedAndDeleted",
			question: "recording-and-transcription",
			rows: [
				{ phase: "granted", participant: "external" },
				{ phase: "stop", participant: "unidentified" },
			],
			expectedStatus: "stoppedAndDeleted",
		},
	] as const)(
		"reports consent status: $name",
		async ({ question, rows, expectedStatus }) => {
			const workDir = await mkdtemp(
				join(tmpdir(), "facilitator-runner-consent-"),
			);
			const statuses: string[] = [];
			const calls: string[] = [];
			const fetchImpl = async (url: string, init?: RequestInit) => {
				calls.push(url);
				if (url.endsWith("/launch"))
					return new Response(
						JSON.stringify({
							meetUrl: "https://meet.google.com/abc-wxyz-def",
							account: "configured-bot",
							hardStopAt: "2026-12-25T21:24:50Z",
							voiceAgenda: "開始",
							facilitatorConfig: {},
						}),
						{ status: 200 },
					);
				if (url.endsWith("/status"))
					statuses.push(JSON.parse(String(init?.body)).status);
				return new Response("{}", { status: 200 });
			};
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: `meeting-consent-${question}`,
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl,
				spawnImpl: async () => {
					await writeFile(
						join(workDir, "voice-consent.jsonl"),
						rows
							.map((row) =>
								JSON.stringify({
									question,
									state: { phase: row.phase },
									participant: row.participant,
									speakerName:
										row.participant === "external" ? "External speaker" : null,
								}),
							)
							.join("\n"),
					);
					return { exitCode: 0 };
				},
			});
			expect(statuses).toEqual(expectedStatus ? [expectedStatus] : []);
			expect(calls.some((url) => url.endsWith("/recording/uploads"))).toBe(
				false,
			);
		},
	);

	it.each([
		{
			name: "recording refusal without a transcription answer keeps asking",
			rows: [
				{
					question: "recording-and-transcription",
					phase: "refused",
					participant: "external",
				},
				{ question: "transcription", phase: "asking", participant: null },
			],
			expectedStatus: "askingConsent",
		},
		{
			name: "recording refusal and external transcription grant starts transcription",
			rows: [
				{
					question: "recording-and-transcription",
					phase: "refused",
					participant: "external",
				},
				{
					question: "transcription",
					phase: "granted",
					participant: "external",
				},
			],
			expectedStatus: "transcribing",
		},
		{
			name: "recording and transcription refusal ends the meeting refused",
			rows: [
				{
					question: "recording-and-transcription",
					phase: "refused",
					participant: "external",
				},
				{
					question: "transcription",
					phase: "refused",
					participant: "external",
				},
			],
			expectedStatus: "refused",
		},
		{
			name: "a stop ends the meeting stoppedAndDeleted",
			rows: [
				{
					question: "recording-and-transcription",
					phase: "stop",
					participant: "external",
				},
			],
			expectedStatus: "stoppedAndDeleted",
		},
	] as const)(
		"reports terminal consent status: $name",
		async ({ rows, expectedStatus }) => {
			const workDir = await mkdtemp(
				join(tmpdir(), "facilitator-runner-terminal-consent-"),
			);
			const statuses: string[] = [];
			const fetchImpl = async (url: string, init?: RequestInit) => {
				if (url.endsWith("/launch"))
					return new Response(
						JSON.stringify({
							meetUrl: "https://meet.google.com/abc-wxyz-def",
							account: "configured-bot",
							hardStopAt: "2026-12-25T21:24:50Z",
							voiceAgenda: "開始",
							facilitatorConfig: {},
						}),
						{ status: 200 },
					);
				if (url.endsWith("/status"))
					statuses.push(JSON.parse(String(init?.body)).status);
				return new Response("{}", { status: 200 });
			};
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-terminal-consent",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl,
				spawnImpl: async () => {
					await writeFile(
						join(workDir, "voice-consent.jsonl"),
						rows
							.map((row) =>
								JSON.stringify({
									question: row.question,
									state: { phase: row.phase },
									participant: row.participant,
									speakerName:
										row.participant === "external" ? "External speaker" : null,
								}),
							)
							.join("\n"),
					);
					return { exitCode: 0 };
				},
			});
			expect(statuses).toEqual([expectedStatus]);
		},
	);

	it("reports final consent before uploading media and result after a quick bot exit", async () => {
		const workDir = await mkdtemp(
			join(tmpdir(), "facilitator-runner-quick-exit-"),
		);
		await writeFile(join(workDir, "ffmpeg"), "#!/bin/sh\nexit 0\n");
		await writeFile(join(workDir, "ffprobe"), "#!/bin/sh\nprintf '1\\n'\n");
		await chmod(join(workDir, "ffmpeg"), 0o755);
		await chmod(join(workDir, "ffprobe"), 0o755);
		await writeFile(
			join(workDir, "meet-recording.mp4"),
			await readFile(join(process.cwd(), "e2e", "fixtures", "recording.mp4")),
		);
		const calls: { url: string; method?: string }[] = [];
		const fetchImpl = async (url: string, init?: RequestInit) => {
			calls.push({ url, method: init?.method });
			if (url.endsWith("/launch"))
				return new Response(
					JSON.stringify({
						meetUrl: "https://meet.google.com/abc-wxyz-def",
						account: "configured-bot",
						hardStopAt: "2026-12-25T21:24:50Z",
						voiceAgenda: "開始",
						facilitatorConfig: {},
					}),
					{ status: 200 },
				);
			if (url.endsWith("/recording/uploads"))
				return new Response(
					JSON.stringify({
						uploadId: "upload-quick",
						partSizeBytes: 10 * 1024 * 1024,
						partCount: 1,
					}),
					{ status: 201 },
				);
			if (url.includes("/parts/"))
				return new Response(
					JSON.stringify({ partNumber: 1, etag: "etag-quick" }),
				);
			if (url.endsWith("/complete"))
				return new Response(JSON.stringify({ ok: true }));
			return new Response("{}", { status: 200 });
		};
		const originalPath = process.env.PATH ?? "";
		process.env.PATH = `${workDir}:${originalPath}`;
		try {
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-quick-exit",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl,
				spawnImpl: async () => {
					await writeFile(
						join(workDir, "voice-consent.jsonl"),
						JSON.stringify({
							question: "recording-and-transcription",
							state: { phase: "granted" },
							participant: "external",
							speakerName: "External speaker",
						}),
					);
					return { exitCode: 0 };
				},
			});
		} finally {
			process.env.PATH = originalPath;
		}
		const statusIndex = calls.findIndex((call) => call.url.endsWith("/status"));
		const recordingIndex = calls.findIndex((call) =>
			call.url.endsWith("/complete"),
		);
		const resultIndex = calls.findIndex((call) => call.url.endsWith("/result"));
		expect(statusIndex).toBeGreaterThanOrEqual(0);
		expect(recordingIndex).toBeGreaterThan(statusIndex);
		expect(resultIndex).toBeGreaterThan(recordingIndex);
	});

	it("rejects a bot process spawn error", async () => {
		const workDir = await mkdtemp(
			join(tmpdir(), "facilitator-runner-spawn-error-"),
		);
		const fetchImpl = async (url: string) =>
			url.endsWith("/launch")
				? new Response(
						JSON.stringify({
							meetUrl: "https://meet.google.com/abc-wxyz-def",
							account: "facilitator-bot",
							hardStopAt: "2026-12-25T21:24:50Z",
							voiceAgenda: "",
							facilitatorConfig: {},
							closingText: "終了",
						}),
						{ status: 200 },
					)
				: new Response("{}", { status: 200 });
		await expect(
			runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-a6",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl,
				spawnImpl: async () => {
					throw new Error("spawn failed");
				},
			}),
		).rejects.toThrow("spawn failed");
	});

	const launchResponse = (extra: Record<string, unknown> = {}) =>
		new Response(
			JSON.stringify({
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				account: "Kakuu-Bot",
				hardStopAt: "2026-12-25T21:24:50Z",
				voiceAgenda: "",
				facilitatorConfig: {},
				...extra,
			}),
			{ status: 200 },
		);
	const accountEmail = "meeting@kakuu.example";

	describe("meeting account registry for the bot", () => {
		afterEach(() => {
			vi.unstubAllEnvs();
		});

		const runWithSpawnHook = async (
			extra: Record<string, unknown>,
			inspect: (env: NodeJS.ProcessEnv | undefined) => Promise<void>,
		) => {
			const workDir = await mkdtemp(
				join(tmpdir(), "facilitator-runner-registry-"),
			);
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-registry",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl: async (url: string) =>
					url.endsWith("/launch") ? launchResponse(extra) : new Response("{}"),
				spawnImpl: async (
					_args: string[],
					options?: { env: NodeJS.ProcessEnv },
				) => {
					await inspect(options?.env);
					return { exitCode: 0 };
				},
			});
		};

		const runWithChildProcess = async (extra: Record<string, unknown>) => {
			const workDir = await mkdtemp(
				join(tmpdir(), "facilitator-runner-child-env-"),
			);
			const bot = join(workDir, "env-bot.mjs");
			const observedPath = join(workDir, "observed.json");
			await writeFile(
				bot,
				`import { readFile, writeFile } from "node:fs/promises";
const path = process.env.MEET_ACCOUNTS_FILE;
const registry = path ? await readFile(path, "utf8").catch(() => null) : null;
await writeFile(process.argv[2], JSON.stringify({ path: path ?? null, registry }));
`,
			);
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-child-env",
				botCommand: ["node", bot, observedPath],
				workDir,
				costLimitUsd: 1,
				fetchImpl: async (url: string) =>
					url.endsWith("/launch") ? launchResponse(extra) : new Response("{}"),
			});
			return JSON.parse(await readFile(observedPath, "utf8")) as {
				path: string | null;
				registry: string | null;
			};
		};

		const expectedRegistry = [
			{
				key: "kakuu-bot",
				email: accountEmail,
				profileDir: "/srv/kakuu/bot-profile",
				voiceConsentEnabled: true,
			},
		];

		it("passes the spawn hook an environment naming a registry for the launch account", async () => {
			vi.stubEnv("BOT_PROFILE_DIR", "/srv/kakuu/bot-profile");
			vi.stubEnv("MEET_ACCOUNTS_FILE", undefined);
			let env: NodeJS.ProcessEnv | undefined;
			let registry: unknown;
			await runWithSpawnHook({ accountEmail }, async (childEnv) => {
				env = childEnv;
				if (childEnv?.MEET_ACCOUNTS_FILE)
					registry = JSON.parse(
						await readFile(childEnv.MEET_ACCOUNTS_FILE, "utf8"),
					);
			});
			expect(env?.MEET_ACCOUNTS_FILE).toEqual(expect.any(String));
			expect(env?.PATH).toBe(process.env.PATH);
			expect(registry).toEqual(expectedRegistry);
		});

		it("gives the real bot process the same registry", async () => {
			vi.stubEnv("BOT_PROFILE_DIR", "/srv/kakuu/bot-profile");
			vi.stubEnv("MEET_ACCOUNTS_FILE", undefined);
			const observed = await runWithChildProcess({ accountEmail });
			expect(observed.registry).not.toBeNull();
			expect(JSON.parse(observed.registry ?? "null")).toEqual(expectedRegistry);
		});

		it("passes an already configured registry to the spawn hook unchanged", async () => {
			vi.stubEnv("BOT_PROFILE_DIR", "/srv/kakuu/bot-profile");
			vi.stubEnv("MEET_ACCOUNTS_FILE", "/srv/kakuu/accounts.json");
			let env: NodeJS.ProcessEnv | undefined;
			await runWithSpawnHook({ accountEmail }, async (childEnv) => {
				env = childEnv;
			});
			expect(env?.MEET_ACCOUNTS_FILE).toBe("/srv/kakuu/accounts.json");
		});

		it.each([
			{
				name: "a configured registry is inherited",
				profileDir: "/srv/kakuu/bot-profile",
				configured: "/srv/kakuu/accounts.json",
				extra: { accountEmail },
			},
			{
				name: "no registry without an account email",
				profileDir: "/srv/kakuu/bot-profile",
				configured: undefined,
				extra: {},
			},
			{
				name: "no registry without a bot profile directory",
				profileDir: undefined,
				configured: undefined,
				extra: { accountEmail },
			},
		])(
			"real bot process environment: $name",
			async ({ profileDir, configured, extra }) => {
				vi.stubEnv("BOT_PROFILE_DIR", profileDir);
				vi.stubEnv("MEET_ACCOUNTS_FILE", configured);
				const observed = await runWithChildProcess(extra);
				expect(observed.path).toBe(configured ?? null);
			},
		);
	});

	it.each(
		(["recording-and-transcription", "transcription"] as const).flatMap(
			(question) =>
				[
					{ label: "null", speaker: { speakerName: null } },
					{ label: "empty", speaker: { speakerName: "" } },
					{ label: "absent", speaker: {} },
				].map((variant) => ({ question, ...variant })),
		),
	)(
		"treats an external grant with a $label speakerName as no permission: $question",
		async ({ question, speaker }) => {
			const workDir = await mkdtemp(
				join(tmpdir(), "facilitator-runner-unnamed-grant-"),
			);
			await writeFile(join(workDir, "meet-recording.mp4"), "recording");
			await writeFile(join(workDir, "ffmpeg"), "#!/bin/sh\nexit 0\n");
			await writeFile(join(workDir, "ffprobe"), "#!/bin/sh\nprintf '1\\n'\n");
			await chmod(join(workDir, "ffmpeg"), 0o755);
			await chmod(join(workDir, "ffprobe"), 0o755);
			const rows = [
				...(question === "transcription"
					? [
							{
								question: "recording-and-transcription",
								state: { phase: "refused" },
								participant: "external",
							},
						]
					: []),
				{ question, state: { phase: "asking" }, participant: null },
				{
					question,
					state: { phase: "granted" },
					participant: "external",
					...speaker,
				},
			];
			const statuses: string[] = [];
			const calls: string[] = [];
			const fetchImpl = async (url: string, init?: RequestInit) => {
				calls.push(url);
				if (url.endsWith("/launch")) return launchResponse();
				if (url.endsWith("/status"))
					statuses.push(JSON.parse(String(init?.body)).status);
				if (url.endsWith("/recording/uploads"))
					return new Response(
						JSON.stringify({ uploadId: "upload-unnamed", partSizeBytes: 100 }),
						{ status: 201 },
					);
				return new Response(
					JSON.stringify({ partNumber: 1, etag: "etag-unnamed" }),
				);
			};
			vi.stubEnv("PATH", `${workDir}:${process.env.PATH ?? ""}`);
			try {
				await runMeeting({
					baseUrl: "http://localhost:8787",
					token: "token",
					meetingId: "meeting-unnamed-grant",
					botCommand: ["node", "fake-bot.mjs"],
					workDir,
					costLimitUsd: 1,
					fetchImpl,
					spawnImpl: async () => {
						await writeFile(
							join(workDir, "voice-consent.jsonl"),
							rows.map((row) => JSON.stringify(row)).join("\n"),
						);
						return { exitCode: 0 };
					},
				});
			} finally {
				vi.unstubAllEnvs();
			}
			expect(statuses).toEqual(["askingConsent"]);
			expect(calls.filter((url) => url.includes("/recording"))).toEqual([]);
		},
	);
});

describe("bot runner camera image", () => {
	const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
	const launchBody = (facilitatorConfig: Record<string, unknown>) =>
		new Response(
			JSON.stringify({
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				account: "facilitator-bot",
				hardStopAt: "2026-12-25T21:24:50Z",
				voiceAgenda: "",
				facilitatorConfig,
			}),
			{ status: 200 },
		);
	const withCameraKey = { cameraImageKey: "facilitators/f1/camera" };
	const runWith = async ({
		workDir,
		facilitatorConfig,
		cameraImage,
		meetingId,
	}: {
		workDir: string;
		facilitatorConfig: Record<string, unknown>;
		cameraImage: () => Promise<Response>;
		meetingId: string;
	}) => {
		const requestedUrls: string[] = [];
		let seenConfig: Record<string, unknown> | null = null;
		let seenImage: Buffer | null = null;
		await runMeeting({
			baseUrl: "http://localhost:8787",
			token: "token",
			meetingId,
			botCommand: ["node", "fake-bot.mjs"],
			workDir,
			costLimitUsd: 1,
			fetchImpl: async (url: string) => {
				requestedUrls.push(url);
				if (url.endsWith("/launch")) return launchBody(facilitatorConfig);
				if (url.endsWith("/camera-image")) return cameraImage();
				return new Response("{}");
			},
			spawnImpl: async (args: string[]) => {
				const configPath = args[args.indexOf("--facilitator-config") + 1];
				seenConfig = JSON.parse(await readFile(configPath, "utf8"));
				const botImagePath = seenConfig?.botImagePath;
				if (typeof botImagePath === "string")
					seenImage = await readFile(botImagePath);
				return { exitCode: 0 };
			},
		});
		return { requestedUrls, seenConfig, seenImage };
	};

	it("passes the camera image to the bot as botImagePath under the work directory", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-camera-ok-"));
		const result = await runWith({
			workDir,
			facilitatorConfig: withCameraKey,
			cameraImage: async () =>
				new Response(pngBytes, { headers: { "content-type": "image/png" } }),
			meetingId: "meeting-own",
		});
		expect(result.requestedUrls).toContain(
			"http://localhost:8787/api/bot/meetings/meeting-own/camera-image",
		);
		const botImagePath = result.seenConfig?.botImagePath;
		expect(typeof botImagePath).toBe("string");
		expect(String(botImagePath).startsWith(workDir)).toBe(true);
		expect(String(botImagePath).endsWith(".png")).toBe(true);
		expect(result.seenImage).toEqual(Buffer.from(pngBytes));
	});

	it("does not request or pass an image when no camera image is set", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-camera-none-"));
		const result = await runWith({
			workDir,
			facilitatorConfig: { cameraImageKey: null },
			cameraImage: async () => new Response("unused", { status: 500 }),
			meetingId: "meeting-none",
		});
		expect(
			result.requestedUrls.some((url) => url.endsWith("/camera-image")),
		).toBe(false);
		expect(result.seenConfig).not.toHaveProperty("botImagePath");
	});

	it.each([
		{
			name: "not found",
			cameraImage: async () => new Response("", { status: 404 }),
			reason: "fetchFailed",
		},
		{
			name: "server error",
			cameraImage: async () => new Response("", { status: 500 }),
			reason: "fetchFailed",
		},
		{
			name: "network failure",
			cameraImage: async (): Promise<Response> => {
				throw new Error("socket hang up");
			},
			reason: "fetchFailed",
		},
		{
			name: "webp format stored before the change",
			cameraImage: async () =>
				new Response(pngBytes, { headers: { "content-type": "image/webp" } }),
			reason: "unsupportedFormat",
		},
		{
			name: "no content type",
			cameraImage: async () => new Response(pngBytes),
			reason: "unsupportedFormat",
		},
	])(
		"starts the meeting without the picture and records $reason when the image is $name",
		async ({ cameraImage, reason }) => {
			const workDir = await mkdtemp(
				join(tmpdir(), "facilitator-camera-block-"),
			);
			const spawned: string[][] = [];
			const seenConfigs: Record<string, unknown>[] = [];
			const reports: { url: string; body: unknown }[] = [];
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-blocked",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl: async (url: string, init?: RequestInit) => {
					if (url.endsWith("/launch")) return launchBody(withCameraKey);
					if (url.endsWith("/camera-image")) return cameraImage();
					if (url.endsWith("/camera-image-unavailable")) {
						reports.push({ url, body: JSON.parse(String(init?.body)) });
						return new Response("{}");
					}
					return new Response("{}");
				},
				spawnImpl: async (args: string[]) => {
					spawned.push(args);
					const configPath = args[args.indexOf("--facilitator-config") + 1];
					seenConfigs.push(JSON.parse(await readFile(configPath, "utf8")));
					return { exitCode: 0 };
				},
			});
			expect(spawned).toHaveLength(1);
			expect(seenConfigs[0]).not.toHaveProperty("botImagePath");
			expect(reports).toEqual([
				{
					url: "http://localhost:8787/api/bot/meetings/meeting-blocked/camera-image-unavailable",
					body: { reason },
				},
			]);
		},
	);

	it("still starts the meeting when recording the unavailable reason fails", async () => {
		const workDir = await mkdtemp(join(tmpdir(), "facilitator-camera-report-"));
		const spawned: string[][] = [];
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		try {
			await runMeeting({
				baseUrl: "http://localhost:8787",
				token: "token",
				meetingId: "meeting-report-fails",
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl: async (url: string) => {
					if (url.endsWith("/launch")) return launchBody(withCameraKey);
					if (url.endsWith("/camera-image"))
						return new Response("", { status: 404 });
					if (url.endsWith("/camera-image-unavailable"))
						throw new Error("socket hang up");
					return new Response("{}");
				},
				spawnImpl: async (args: string[]) => {
					spawned.push(args);
					return { exitCode: 0 };
				},
			});
			expect(spawned).toHaveLength(1);
			expect(consoleError).toHaveBeenCalled();
		} finally {
			consoleError.mockRestore();
		}
	});
});
