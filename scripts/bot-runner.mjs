import {
	access,
	mkdtemp,
	open,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
const execFileAsync = promisify(execFile);
const request = async (fetchImpl, url, token, init = {}) => {
	const response = await fetchImpl(url, {
		...init,
		headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
	});
	if (!response.ok) throw new Error(`API request failed: ${response.status}`);
	return response;
};
const botImageExtensions = { "image/png": "png", "image/jpeg": "jpg" };
const fetchBotCameraImage = async ({
	fetchImpl,
	baseUrl,
	token,
	meetingId,
	workDir,
}) => {
	let response;
	try {
		response = await fetchImpl(
			`${baseUrl}/api/bot/meetings/${meetingId}/camera-image`,
			{ headers: { authorization: `Bearer ${token}` } },
		);
	} catch (error) {
		console.error(
			`camera image of meeting ${meetingId} cannot be fetched: ${error instanceof Error ? error.message : String(error)}`,
		);
		return { unavailableReason: "fetchFailed" };
	}
	if (!response.ok) {
		console.error(
			`camera image of meeting ${meetingId} cannot be fetched: HTTP ${response.status}`,
		);
		return { unavailableReason: "fetchFailed" };
	}
	const contentType = (response.headers.get("content-type") ?? "")
		.split(";")[0]
		.trim();
	const extension = botImageExtensions[contentType];
	if (!extension) {
		console.error(
			`camera image of meeting ${meetingId} has unsupported format ${contentType || "(none)"}`,
		);
		return { unavailableReason: "unsupportedFormat" };
	}
	const botImagePath = join(workDir, `camera.${extension}`);
	await writeFile(botImagePath, Buffer.from(await response.arrayBuffer()));
	return { botImagePath };
};
const reportCameraImageUnavailable = async ({
	fetchImpl,
	baseUrl,
	token,
	meetingId,
	reason,
}) => {
	try {
		const response = await fetchImpl(
			`${baseUrl}/api/bot/meetings/${meetingId}/camera-image-unavailable`,
			{
				method: "PUT",
				headers: {
					authorization: `Bearer ${token}`,
					"content-type": "application/json",
				},
				body: JSON.stringify({ reason }),
			},
		);
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
	} catch (error) {
		console.error(
			`reason ${reason} of the camera image of meeting ${meetingId} was not recorded: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
};
const file = async (path) => readFile(path).catch(() => null);
const phase = async (path) => {
	const content = await file(path);
	if (!content) return null;
	const rows = content
		.toString()
		.trim()
		.split(/\r?\n/)
		.filter(Boolean)
		.map((line) => {
			try {
				return JSON.parse(line);
			} catch {
				return null;
			}
		})
		.filter(Boolean)
		.filter((row) => typeof row.state?.phase === "string");
	const latest = rows.at(-1);
	const hasExternalSpeaker = (row) =>
		row.participant === "external" &&
		typeof row.speakerName === "string" &&
		row.speakerName.trim() !== "";
	if (rows.some((row) => row.state?.phase === "stop"))
		return "stoppedAndDeleted";
	if (!latest?.state?.phase) return null;
	const recordingRows = rows.filter(
		(row) => row.question === "recording-and-transcription",
	);
	const transcriptionRows = rows.filter(
		(row) => row.question === "transcription",
	);
	if (recordingRows.some((row) => row.state?.phase === "refused")) {
		const transcription = transcriptionRows.at(-1);
		if (
			transcription?.state?.phase === "granted" &&
			hasExternalSpeaker(transcription)
		)
			return "transcribing";
		if (transcription?.state?.phase === "refused") return "refused";
		return "askingConsent";
	}
	if (latest.state.phase === "asking") return "askingConsent";
	if (
		latest.state.phase === "granted" &&
		!hasExternalSpeaker(latest) &&
		rows.some(
			(row) =>
				row.question === latest.question && row.state?.phase === "asking",
		)
	)
		return "askingConsent";
	if (latest.state.phase === "refused") return "refused";
	if (latest.state.phase !== "granted" || !hasExternalSpeaker(latest))
		return null;
	return latest.question === "recording-and-transcription"
		? "recordingAndTranscribing"
		: latest.question === "transcription"
			? "transcribing"
			: null;
};
export async function runMeeting({
	baseUrl,
	token,
	meetingId,
	botCommand,
	workDir,
	costLimitUsd,
	fetchImpl = fetch,
	spawnImpl,
}) {
	if (!Number.isFinite(Number(costLimitUsd)) || Number(costLimitUsd) <= 0)
		throw new Error("VOICE_COST_LIMIT_USD must be a positive number");
	const launch = await (
		await request(
			fetchImpl,
			`${baseUrl}/api/bot/meetings/${meetingId}/launch`,
			token,
			{ method: "POST" },
		)
	).json();
	const config = join(workDir, "facilitator.json");
	let botImagePath = null;
	if (launch.facilitatorConfig?.cameraImageKey) {
		const cameraImage = await fetchBotCameraImage({
			fetchImpl,
			baseUrl,
			token,
			meetingId,
			workDir,
		});
		if (cameraImage.unavailableReason)
			await reportCameraImageUnavailable({
				fetchImpl,
				baseUrl,
				token,
				meetingId,
				reason: cameraImage.unavailableReason,
			});
		botImagePath = cameraImage.botImagePath ?? null;
	}
	await writeFile(
		config,
		JSON.stringify({
			...launch.facilitatorConfig,
			...(botImagePath ? { botImagePath } : {}),
		}),
	);
	const childEnv = { ...process.env };
	if (
		!childEnv.MEET_ACCOUNTS_FILE &&
		childEnv.BOT_PROFILE_DIR &&
		typeof launch.accountEmail === "string" &&
		launch.accountEmail
	) {
		const accountsFile = join(workDir, "meet-accounts.json");
		await writeFile(
			accountsFile,
			JSON.stringify([
				{
					key: String(launch.account).toLowerCase(),
					email: launch.accountEmail,
					profileDir: childEnv.BOT_PROFILE_DIR,
					voiceConsentEnabled: true,
				},
			]),
		);
		childEnv.MEET_ACCOUNTS_FILE = accountsFile;
	}
	const args = [
		...botCommand,
		launch.meetUrl,
		"--account",
		launch.account,
		"--voice-consent-mode",
	];
	if (costLimitUsd !== null && costLimitUsd !== undefined)
		args.push("--voice-cost-limit-usd", String(costLimitUsd));
	args.push("--facilitator-config", config);
	if (launch.voiceAgenda) args.push("--voice-agenda", launch.voiceAgenda);
	args.push("--out-dir", workDir, "--record-hard-stop-at", launch.hardStopAt);
	let child;
	let recordingPermitted = false;
	let mediaUploadFailed = false;
	let lastPhase = null;
	const reportConsent = async () => {
		const current = await phase(join(workDir, "voice-consent.jsonl"));
		const reportedPhase = current ?? lastPhase;
		if (reportedPhase && reportedPhase !== lastPhase) {
			lastPhase = reportedPhase;
			recordingPermitted = current === "recordingAndTranscribing";
			for (let attempt = 0; attempt < 3; attempt += 1) {
				try {
					await request(
						fetchImpl,
						`${baseUrl}/api/bot/meetings/${meetingId}/status`,
						token,
						{
							method: "PUT",
							headers: { "content-type": "application/json" },
							body: JSON.stringify({ status: reportedPhase }),
						},
					);
					break;
				} catch {
					if (attempt === 2) break;
				}
			}
		}
	};
	if (spawnImpl) child = await spawnImpl(args, { env: childEnv });
	else
		child = await new Promise((resolve, reject) => {
			const process = spawn(args[0], args.slice(1), { env: childEnv });
			process.stdout?.resume();
			process.stderr?.setEncoding("utf8");
			const stderrChunks = [];
			process.stderr?.on("data", (chunk) => stderrChunks.push(String(chunk)));
			process.stderr?.resume();
			process.once("error", reject);
			const timer = setInterval(async () => {
				await reportConsent().catch(() => undefined);
			}, 1000);
			process.once("close", async (exitCode) => {
				clearInterval(timer);
				if (stderrChunks.length)
					globalThis.process.stderr.write(stderrChunks.join(""));
				try {
					await reportConsent();
					resolve({ exitCode: exitCode ?? 1 });
				} catch (error) {
					reject(error);
				}
			});
		});
	if (spawnImpl) await reportConsent();
	const recordingPath = join(workDir, "meet-recording.mp4");
	const recordingStats = await stat(recordingPath).catch(() => null);
	let durationSeconds = null;
	if (recordingStats && recordingPermitted) {
		const thumbnailPath = join(workDir, "meet-recording.jpg");
		let recordingUploadSucceeded = true;
		let uploadId = null;
		try {
			const created = await request(
				fetchImpl,
				`${baseUrl}/api/bot/meetings/${meetingId}/recording/uploads`,
				token,
				{
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						sizeBytes: recordingStats.size,
						contentType: "video/mp4",
					}),
				},
			);
			const upload = await created.json();
			uploadId = upload.uploadId;
			const partSize = upload.partSizeBytes;
			if (
				typeof uploadId !== "string" ||
				!Number.isInteger(partSize) ||
				partSize < 1
			)
				throw new Error("invalid recording upload response");
			const handle = await open(recordingPath, "r");
			try {
				const parts = [];
				for (
					let partNumber = 1, offset = 0;
					offset < recordingStats.size;
					partNumber += 1, offset += partSize
				) {
					const length = Math.min(partSize, recordingStats.size - offset);
					const buffer = Buffer.alloc(length);
					let bytesRead = 0;
					while (bytesRead < length) {
						const readResult = await handle.read(
							buffer,
							bytesRead,
							length - bytesRead,
							offset + bytesRead,
						);
						if (readResult.bytesRead === 0)
							throw new Error("unexpected recording EOF");
						bytesRead += readResult.bytesRead;
					}
					const response = await request(
						fetchImpl,
						`${baseUrl}/api/bot/meetings/${meetingId}/recording/uploads/${uploadId}/parts/${partNumber}`,
						token,
						{
							method: "PUT",
							headers: { "content-type": "application/octet-stream" },
							body: buffer,
						},
					);
					const result = await response.json();
					parts.push({ partNumber: result.partNumber, etag: result.etag });
				}
				await request(
					fetchImpl,
					`${baseUrl}/api/bot/meetings/${meetingId}/recording/uploads/${uploadId}/complete`,
					token,
					{
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ parts }),
					},
				);
			} finally {
				await handle.close();
			}
		} catch (error) {
			console.error("recording upload failed", error);
			if (uploadId) {
				try {
					await request(
						fetchImpl,
						`${baseUrl}/api/bot/meetings/${meetingId}/recording/uploads/${uploadId}`,
						token,
						{ method: "DELETE" },
					);
				} catch (abortError) {
					console.error("recording upload abort failed", abortError);
				}
			}
			mediaUploadFailed = true;
			recordingUploadSucceeded = false;
		}
		if (recordingUploadSucceeded) {
			try {
				await execFileAsync("ffmpeg", [
					"-y",
					"-i",
					recordingPath,
					"-frames:v",
					"1",
					thumbnailPath,
				]);
			} catch {}
			try {
				const result = await execFileAsync("ffprobe", [
					"-v",
					"error",
					"-show_entries",
					"format=duration",
					"-of",
					"default=noprint_wrappers=1:nokey=1",
					recordingPath,
				]);
				durationSeconds = Number.parseFloat(result.stdout.trim());
				if (!Number.isFinite(durationSeconds)) durationSeconds = null;
			} catch {}
		}
		const thumbnail = await file(thumbnailPath);
		if (thumbnail)
			await request(
				fetchImpl,
				`${baseUrl}/api/bot/meetings/${meetingId}/thumbnail`,
				token,
				{
					method: "PUT",
					headers: { "content-type": "image/jpeg" },
					body: thumbnail,
				},
			).catch(() => {
				mediaUploadFailed = true;
			});
	}
	const admitted = await access(join(workDir, "screenshots", "04-admitted.png"))
		.then(() => true)
		.catch(async () =>
			(
				await (
					await import("node:fs/promises")
				)
					.readdir(join(workDir, "screenshots"))
					.catch(() => [])
			).some((name) => /^04-admitted.*\.png$/.test(name)),
		);
	await request(
		fetchImpl,
		`${baseUrl}/api/bot/meetings/${meetingId}/result`,
		token,
		{
			method: "PUT",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				exitCode: child.exitCode ?? 1,
				admitted,
				meetStreamJsonl:
					(await file(join(workDir, "meet-stream.jsonl")))?.toString() ?? null,
				voiceConsentJsonl:
					(await file(join(workDir, "voice-consent.jsonl")))?.toString() ??
					null,
				durationSeconds,
			}),
		},
	);
	if (mediaUploadFailed) throw new Error("media upload failed");
	return child;
}
if (
	process.argv[1] &&
	resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	const [, , command, ...args] = process.argv;
	const required = [
		"FACILITATOR_URL",
		"BOT_API_TOKEN",
		"BOT_COMMAND",
		"OPENAI_API_KEY",
		"VOICE_COST_LIMIT_USD",
	];
	if (required.some((key) => !process.env[key])) {
		console.error("missing required environment");
		process.exit(1);
	}
	try {
		if (command === "run" && args.length === 1) {
			const meetingWorkDir = await mkdtemp(
				join(tmpdir(), "facilitator-meeting-"),
			);
			try {
				await runMeeting({
					baseUrl: process.env.FACILITATOR_URL,
					token: process.env.BOT_API_TOKEN,
					meetingId: args[0],
					botCommand: process.env.BOT_COMMAND.split(" "),
					workDir: meetingWorkDir,
					costLimitUsd: process.env.VOICE_COST_LIMIT_USD
						? Number(process.env.VOICE_COST_LIMIT_USD)
						: null,
				});
			} finally {
				await rm(meetingWorkDir, { recursive: true, force: true });
			}
		} else if (command === "due" && args.length === 2) {
			const response = await request(
				fetch,
				`${process.env.FACILITATOR_URL}/api/bot/meetings/due?tenantSlug=${encodeURIComponent(args[0])}&before=${encodeURIComponent(args[1])}`,
				process.env.BOT_API_TOKEN,
			);
			const due = await response.json();
			for (const meeting of due.meetings) {
				const meetingWorkDir = await mkdtemp(
					join(tmpdir(), "facilitator-meeting-"),
				);
				try {
					await runMeeting({
						baseUrl: process.env.FACILITATOR_URL,
						token: process.env.BOT_API_TOKEN,
						meetingId: meeting.id,
						botCommand: process.env.BOT_COMMAND.split(" "),
						workDir: meetingWorkDir,
						costLimitUsd: process.env.VOICE_COST_LIMIT_USD
							? Number(process.env.VOICE_COST_LIMIT_USD)
							: null,
					});
				} finally {
					await rm(meetingWorkDir, { recursive: true, force: true });
				}
			}
		} else {
			console.error("unknown command");
			process.exit(1);
		}
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
