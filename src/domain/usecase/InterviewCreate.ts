import type {
	InterviewApplicantRepository,
	InterviewRepository,
} from "./adapter-interface/repository/InterviewRepository";
import type { InterviewTokenCrypto } from "./adapter-interface/InterviewTokenCrypto";
import { isUtcInstant } from "../entity/Interview";

export type InterviewCreateResult =
	| { ok: true; token: string }
	| { ok: false; reason: "applicantNotFound" | "startsAtInvalid" };

export class InterviewCreate {
	constructor(
		private readonly deps: {
			interviews: InterviewRepository;
			applicants: InterviewApplicantRepository;
			tokenCrypto: InterviewTokenCrypto;
			clock: { nowIso(): string };
		},
	) {}

	async run(input: {
		bookingId: string;
		applicantSlug: string;
		startsAtIso: string;
	}): Promise<InterviewCreateResult> {
		if (!isUtcInstant(input.startsAtIso))
			return { ok: false, reason: "startsAtInvalid" };
		const applicant = await this.deps.applicants.findBySlug(
			input.applicantSlug,
		);
		if (!applicant) return { ok: false, reason: "applicantNotFound" };

		const token = await this.deps.tokenCrypto.signBookingId(input.bookingId);
		const tokenHash = await this.deps.tokenCrypto.hash(token);
		const existing = await this.deps.interviews.findByBookingId(
			input.bookingId,
		);
		if (!existing) {
			await this.deps.interviews.save({
				bookingId: input.bookingId,
				applicantSlug: input.applicantSlug,
				startsAtIso: input.startsAtIso,
				tokenHash,
				status: "scheduled",
				endReason: null,
				deviceClaimHash: null,
				transcriptRefusedAt: null,
				humanInterviewStartsAtIso: null,
			});
			return { ok: true, token };
		}
		if (
			Date.parse(this.deps.clock.nowIso()) < Date.parse(existing.startsAtIso)
		) {
			await this.deps.interviews.save({
				...existing,
				applicantSlug: input.applicantSlug,
				startsAtIso: input.startsAtIso,
			});
		}
		return { ok: true, token };
	}
}
