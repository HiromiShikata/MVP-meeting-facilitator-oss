import type { InterviewRepository } from "./adapter-interface/repository/InterviewRepository";
import type { InterviewTokenCrypto } from "./adapter-interface/InterviewTokenCrypto";
import { interviewWindowState } from "../entity/Interview";

export type InterviewClaimResult =
	| { ok: true; status: "claimed" | "resumed" }
	| { ok: false; reason: "notFound" | "notOpen" | "claimedByAnotherDevice" };

export class InterviewClaim {
	constructor(
		private readonly deps: {
			interviews: InterviewRepository;
			tokenCrypto: InterviewTokenCrypto;
			clock: { nowIso(): string };
		},
	) {}

	async run(input: {
		token: string;
		deviceClaimHash: string;
	}): Promise<InterviewClaimResult> {
		const tokenHash = await this.deps.tokenCrypto.hash(input.token);
		const interview = await this.deps.interviews.findByTokenHash(tokenHash);
		if (!interview) return { ok: false, reason: "notFound" };
		if (
			interviewWindowState(interview.startsAtIso, this.deps.clock.nowIso()) !==
			"open"
		)
			return { ok: false, reason: "notOpen" };
		if (interview.deviceClaimHash === null) {
			await this.deps.interviews.save({
				...interview,
				deviceClaimHash: input.deviceClaimHash,
				status: "inProgress",
			});
			return { ok: true, status: "claimed" };
		}
		if (interview.deviceClaimHash === input.deviceClaimHash)
			return { ok: true, status: "resumed" };
		return { ok: false, reason: "claimedByAnotherDevice" };
	}
}
