import { describe, expect, it } from "vitest";
import { MeetingVoiceConsentParse } from "./MeetingVoiceConsentParse";

const questionByTarget = {
	recordingAndTranscription: "recording-and-transcription",
	transcription: "transcription",
} as const;

const consentLog = (
	target: keyof typeof questionByTarget,
	answers: Array<"granted" | "refused">,
) =>
	[
		JSON.stringify({
			question: questionByTarget[target],
			state: { phase: "asking", askedAtMs: 1000 },
			participant: "external",
			speakerName: "Guest",
		}),
		...answers.map((phase, index) =>
			JSON.stringify({
				question: questionByTarget[target],
				state: {
					phase,
					decidedAtMs: 2000 + index * 1000,
					utterance: phase === "granted" ? "yes" : "no",
				},
				participant: "external",
				speakerName: "Guest",
			}),
		),
	].join("\n");

describe("MeetingVoiceConsentParse", () => {
	it.each([
		{ target: "recordingAndTranscription" as const, phase: "granted" as const },
		{ target: "transcription" as const, phase: "granted" as const },
	])("returns a grant for one external grant: $target", ({ target, phase }) => {
		expect(
			MeetingVoiceConsentParse(consentLog(target, [phase]))[0]?.answer
				?.judgement,
		).toBe("granted");
	});

	it.each([
		{ target: "recordingAndTranscription" as const, phase: "refused" as const },
		{ target: "transcription" as const, phase: "refused" as const },
	])(
		"returns a refusal for one external refusal: $target",
		({ target, phase }) => {
			expect(
				MeetingVoiceConsentParse(consentLog(target, [phase]))[0]?.answer
					?.judgement,
			).toBe("refused");
		},
	);

	it.each(["recordingAndTranscription", "transcription"] as const)(
		"returns no answer for an unanswered question: %s",
		(target) => {
			expect(
				MeetingVoiceConsentParse(consentLog(target, []))[0]?.answer,
			).toBeNull();
		},
	);

	it.each(["recordingAndTranscription", "transcription"] as const)(
		"refuses when an external refusal is followed by an external grant: %s",
		(target) => {
			expect(
				MeetingVoiceConsentParse(consentLog(target, ["refused", "granted"]))[0]
					?.answer?.judgement,
			).toBe("refused");
		},
	);

	it.each(["recordingAndTranscription", "transcription"] as const)(
		"refuses when an external grant is followed by an external refusal: %s",
		(target) => {
			expect(
				MeetingVoiceConsentParse(consentLog(target, ["granted", "refused"]))[0]
					?.answer?.judgement,
			).toBe("refused");
		},
	);
});
