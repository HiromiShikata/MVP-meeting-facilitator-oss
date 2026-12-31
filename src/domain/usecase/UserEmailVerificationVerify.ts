import type { Clock } from "./adapter-interface/repository";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";
import { constantTimeEqual } from "./constantTimeEqual";

const MAX_FAILED_ATTEMPT_COUNT = 5;

export async function UserEmailVerificationVerify(
	deps: {
		verifications: UserEmailVerificationRepository;
		clock: Clock;
		hashCode: (code: string) => string | Promise<string>;
	},
	input: { email: string; code: string },
) {
	const nowIso = deps.clock.nowIso();
	const verification = await deps.verifications.findLatestByEmail(input.email);
	if (!verification)
		return { ok: false as const, reason: "notRequested" as const };
	if (Date.parse(nowIso) >= Date.parse(verification.expiresAtIso))
		return { ok: false as const, reason: "codeExpired" as const };
	if (verification.usedAtIso !== null)
		return { ok: false as const, reason: "codeUsed" as const };
	if (verification.failedAttemptCount >= MAX_FAILED_ATTEMPT_COUNT)
		return { ok: false as const, reason: "codeLocked" as const };
	const failedAttemptCount = await deps.verifications.recordFailedAttempt(
		verification.id,
		MAX_FAILED_ATTEMPT_COUNT,
	);
	if (failedAttemptCount === null) {
		// A simultaneous request used the code or counted the last allowed attempt after this read.
		const latest = await deps.verifications.findLatestByEmail(input.email);
		return latest?.id === verification.id && latest.usedAtIso !== null
			? { ok: false as const, reason: "codeUsed" as const }
			: { ok: false as const, reason: "codeLocked" as const };
	}
	if (
		constantTimeEqual(await deps.hashCode(input.code), verification.codeHash)
	) {
		if (!(await deps.verifications.markUsed(verification.id, nowIso)))
			return { ok: false as const, reason: "codeUsed" as const };
		return {
			ok: true as const,
			userEmailVerificationId: verification.id,
		};
	}
	return failedAttemptCount >= MAX_FAILED_ATTEMPT_COUNT
		? { ok: false as const, reason: "codeLocked" as const }
		: { ok: false as const, reason: "codeMismatch" as const };
}
