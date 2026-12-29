import type { Clock } from "./adapter-interface/repository";
import type { UserTwoFactorDisableAttemptRepository } from "./adapter-interface/repository/UserTwoFactorDisableAttemptRepository";

export const TWO_FACTOR_DISABLE_MAX_FAILED_ATTEMPTS = 5;
export const TWO_FACTOR_DISABLE_LOCK_MINUTES = 15;

type LockoutDependencies = {
	attempts: UserTwoFactorDisableAttemptRepository;
	clock: Clock;
};

export async function UserTwoFactorDisableLocked(
	deps: LockoutDependencies,
	userId: string,
): Promise<boolean> {
	const attempt = await deps.attempts.findByUserId(userId);
	if (!attempt || attempt.lockedUntilIso === null) return false;
	return attempt.lockedUntilIso > deps.clock.nowIso();
}

export async function UserTwoFactorDisableFailureRecord(
	deps: LockoutDependencies,
	userId: string,
): Promise<void> {
	const previous = (await deps.attempts.findByUserId(userId)) ?? {
		userId,
		failedAttempts: 0,
		lockedUntilIso: null,
	};
	const failedAttempts = previous.failedAttempts + 1;
	if (failedAttempts < TWO_FACTOR_DISABLE_MAX_FAILED_ATTEMPTS) {
		await deps.attempts.save({ ...previous, failedAttempts });
		return;
	}
	const lockedUntilIso = new Date(
		Date.parse(deps.clock.nowIso()) + TWO_FACTOR_DISABLE_LOCK_MINUTES * 60_000,
	).toISOString();
	await deps.attempts.save({ userId, failedAttempts: 0, lockedUntilIso });
}

export async function UserTwoFactorDisableFailuresClear(
	deps: LockoutDependencies,
	userId: string,
): Promise<void> {
	await deps.attempts.deleteByUserId(userId);
}
