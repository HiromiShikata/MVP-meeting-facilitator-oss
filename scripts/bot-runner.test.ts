import { execFile } from "node:child_process";
import { chmod, mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it, vi } from "vitest";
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
		const calls: string[] = [];
		const fetchImpl = async (url: string) => {
			calls.push(url);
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
		expect(calls.some((url) => url.endsWith("/recording"))).toBe(false);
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
		["asking", "askingConsent"],
		["granted-recording", "recordingAndTranscribing"],
		["granted-transcription", "transcribing"],
		["refused-recording", null],
		["not-recorded-transcription", null],
	] as const)(
		"reports the latest consent phase as %s",
		async (phaseName, expectedStatus) => {
			const workDir = await mkdtemp(
				join(tmpdir(), "facilitator-runner-consent-"),
			);
			const statuses: string[] = [];
			const question = phaseName.endsWith("transcription")
				? "transcription"
				: "recording-and-transcription";
			const phase = phaseName.split("-")[0];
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
				meetingId: `meeting-consent-${question}`,
				botCommand: ["node", "fake-bot.mjs"],
				workDir,
				costLimitUsd: 1,
				fetchImpl,
				spawnImpl: async () => {
					await writeFile(
						join(workDir, "voice-consent.jsonl"),
						JSON.stringify({
							question,
							state: { phase },
						}),
					);
					return { exitCode: 0 };
				},
			});
			expect(statuses).toEqual(expectedStatus ? [expectedStatus] : []);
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
		const calls: string[] = [];
		const fetchImpl = async (url: string) => {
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
						}),
					);
					return { exitCode: 0 };
				},
			});
		} finally {
			process.env.PATH = originalPath;
		}
		const statusIndex = calls.findIndex((url) => url.endsWith("/status"));
		const recordingIndex = calls.findIndex((url) => url.endsWith("/recording"));
		const resultIndex = calls.findIndex((url) => url.endsWith("/result"));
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
});
