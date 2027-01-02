import type {
	InterviewRepository,
	InterviewTranscriptRepository,
} from "./adapter-interface/repository/InterviewRepository";

export type InterviewTranscriptRefuseResult =
	{ ok: true } | { ok: false; reason: "notFound" };

export class InterviewTranscriptRefuse {
	constructor(
		private readonly deps: {
			interviews: InterviewRepository;
			transcripts: InterviewTranscriptRepository;
			clock: { nowIso(): string };
		},
	) {}

	async run(input: {
		bookingId: string;
	}): Promise<InterviewTranscriptRefuseResult> {
		const interview = await this.deps.interviews.findByBookingId(
			input.bookingId,
		);
		if (!interview) return { ok: false, reason: "notFound" };
		await this.deps.transcripts.deleteByBookingId(input.bookingId);
		if (interview.transcriptRefusedAt === null)
			await this.deps.interviews.save({
				...interview,
				transcriptRefusedAt: this.deps.clock.nowIso(),
			});
		return { ok: true };
	}
}
