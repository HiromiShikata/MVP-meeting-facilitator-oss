import type { MeetingConsentRequest } from "../entity/MeetingConsentRequest";
import type { MeetingConsentAnswer } from "../entity/MeetingConsentAnswer";
const texts = {
	recordingAndTranscription:
		"議事録の作成のために録画と文字起こしを行って良いでしょうか？",
	transcription: "では文字起こしはよろしいでしょうか？",
} as const;
export function MeetingVoiceConsentParse(jsonl: string): Array<{
	target: "recordingAndTranscription" | "transcription";
	request: MeetingConsentRequest;
	answer: MeetingConsentAnswer | null;
}> {
	const rows = jsonl.split(/\r?\n/).flatMap((line) => {
		try {
			return [
				JSON.parse(line) as {
					question?: string;
					state?: {
						phase: string;
						askedAtMs?: number;
						decidedAtMs?: number;
						utterance?: string;
					};
					recordedAtMs?: number;
					participant?: "external" | "internal" | "unidentified" | null;
					speakerName?: string | null;
				},
			];
		} catch {
			return [];
		}
	});
	const out = [];
	for (const target of [
		"recordingAndTranscription",
		"transcription",
	] as const) {
		const key =
			target === "recordingAndTranscription"
				? "recording-and-transcription"
				: "transcription";
		const rs = rows.filter((r) => r.question === key);
		const asking = rs.find((r) => r.state?.phase === "asking");
		if (!asking) continue;
		const request = {
			id: crypto.randomUUID(),
			meetingId: "",
			target,
			text: texts[target],
			askedAt: new Date(
				asking.state?.askedAtMs ?? asking.recordedAtMs ?? 0,
			).toISOString(),
		};
		const decidedRows = rs.filter((r) =>
			["granted", "refused", "not-recorded", "stop"].includes(
				r.state?.phase ?? "",
			),
		);
		const decided =
			decidedRows
				.filter(
					(r) => r.state?.phase === "refused" || r.state?.phase === "stop",
				)
				.at(-1) ?? decidedRows.at(-1);
		const answer: MeetingConsentAnswer | null = decided
			? {
					id: crypto.randomUUID(),
					requestId: request.id,
					text: decided.state?.utterance?.trim() || null,
					judgement: (decided.state?.phase === "granted" &&
					decided.participant === "external" &&
					decided.speakerName !== null &&
					decided.speakerName !== undefined
						? "granted"
						: decided.state?.phase === "refused" ||
								decided.state?.phase === "stop"
							? "refused"
							: "unknown") as MeetingConsentAnswer["judgement"],
					speakerName: decided.speakerName ?? null,
					answeredAt: new Date(
						decided.state?.decidedAtMs ?? decided.recordedAtMs ?? 0,
					).toISOString(),
				}
			: null;
		out.push({ target, request, answer });
	}
	return out;
}
