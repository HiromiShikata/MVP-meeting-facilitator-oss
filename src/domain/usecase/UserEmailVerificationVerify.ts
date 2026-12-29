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
	if (
		constantTimeEqual(await deps.hashCode(input.code), verification.codeHash)
	) {
		await deps.verifications.save({ ...verification, usedAtIso: nowIso });
		return {
			ok: true as const,
			userEmailVerificationId: verification.id,
		};
	}
	const failedAttemptCount = verification.failedAttemptCount + 1;
	await deps.verifications.save({ ...verification, failedAttemptCount });
	return failedAttemptCount >= MAX_FAILED_ATTEMPT_COUNT
		? { ok: false as const, reason: "codeLocked" as const }
		: { ok: false as const, reason: "codeMismatch" as const };
}
