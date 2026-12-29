import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const outputDirectory = process.argv[process.argv.indexOf("--out-dir") + 1];
await mkdir(join(outputDirectory, "screenshots"), { recursive: true });
await writeFile(
	join(outputDirectory, "screenshots", "04-admitted.png"),
	"replay",
);
await writeFile(
	join(outputDirectory, "voice-consent.jsonl"),
	`${JSON.stringify({ question: "recording-and-transcription", state: { phase: "asking", askedAtMs: 1798231856736 }, recordedAtMs: 1798231856736, participant: null, speakerName: null })}\n${JSON.stringify({ question: "recording-and-transcription", state: { phase: "granted", decidedAtMs: 1798231880529, utterance: " はい、大丈夫です" }, recordedAtMs: 1798231883529, participant: "external", speakerName: "白石美咲" })}\n`,
);
await writeFile(
	join(outputDirectory, "meet-stream.jsonl"),
	`${JSON.stringify({ timestamp: "2026-12-25T20:51:18.000Z", speaker: "白石美咲", text: "はい、大丈夫です" })}\n`,
);
await writeFile(
	join(outputDirectory, "meet-recording.mp4"),
	await readFile(
		join(dirname(fileURLToPath(import.meta.url)), "recording.mp4"),
	),
);
