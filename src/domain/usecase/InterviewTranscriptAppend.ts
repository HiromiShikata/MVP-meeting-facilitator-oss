import type {
	InterviewRepository,
	InterviewTranscriptRepository,
} from "./adapter-interface/repository/InterviewRepository";
import type { InterviewTranscriptLine } from "../entity/InterviewTranscriptLine";

export type InterviewTranscriptAppendResult =
	{ ok: true } | { ok: false; reason: "notFound" | "transcriptRefused" };

export class InterviewTranscriptAppend {
	constructor(
		private readonly deps: {
			interviews: InterviewRepository;
			transcripts: InterviewTranscriptRepository;
		},
	) {}

	async run(input: {
		bookingId: string;
		lines: InterviewTranscriptLine[];
	}): Promise<InterviewTranscriptAppendResult> {
		const interview = await this.deps.interviews.findByBookingId(
			input.bookingId,
		);
		if (!interview) return { ok: false, reason: "notFound" };
		if (interview.transcriptRefusedAt !== null)
			return { ok: false, reason: "transcriptRefused" };
		await this.deps.transcripts.append(input.bookingId, input.lines);
		return { ok: true };
	}
}
