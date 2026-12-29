import type { Clock } from "./adapter-interface/repository";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";

const UNSIGNED_VERIFICATION_RETENTION_MS = 24 * 60 * 60 * 1000;

export async function UserEmailVerificationPurge(deps: {
	verifications: UserEmailVerificationRepository;
	clock: Clock;
}): Promise<void> {
	const cutoffIso = new Date(
		Date.parse(deps.clock.nowIso()) - UNSIGNED_VERIFICATION_RETENTION_MS,
	).toISOString();
	await deps.verifications.deleteExpiredWithoutSignUpBefore(cutoffIso);
}
