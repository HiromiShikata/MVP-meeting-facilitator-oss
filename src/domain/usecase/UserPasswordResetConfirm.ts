import type { Clock, UserRepository } from "./adapter-interface/repository";
import type { UserPasswordResetRepository } from "./adapter-interface/repository/UserPasswordResetRepository";
import type { UserSessionRevocationRepository } from "./adapter-interface/repository/UserSessionRevocationRepository";
import { secureEquals } from "./secureEquals";

const maxFailedAttempts = 5;

type Dependencies = {
	users: UserRepository;
	passwordResets: UserPasswordResetRepository;
	sessionRevocations: UserSessionRevocationRepository;
	clock: Clock;
	hashToken: (value: string) => Promise<string>;
	hashPassword: (value: string) => Promise<string>;
};

export async function UserPasswordResetConfirm(
	deps: Dependencies,
	input: { email: string; code: string; newPassword: string },
) {
	const invalid = { ok: false as const, reason: "invalidResetCode" as const };
	const candidates = (await deps.users.findAllByEmail(input.email)).filter(
		(user) => user.status === "active" && user.passwordHash !== null,
	);
	if (candidates.length !== 1) return invalid;
	const [user] = candidates;
	const reset = await deps.passwordResets.findByUserId(user.id);
	const nowIso = deps.clock.nowIso();
	if (
		!reset ||
		reset.usedAtIso !== null ||
		reset.expiresAtIso <= nowIso ||
		reset.failedAttempts >= maxFailedAttempts
	)
		return invalid;
	const failedAttempts = await deps.passwordResets.recordFailedAttempt(
		user.id,
		maxFailedAttempts,
	);
	if (failedAttempts === null) return invalid;
	const codeHash = await deps.hashToken(`${user.id}:${input.code}`);
	if (!secureEquals(codeHash, reset.codeHash)) return invalid;
	if (!(await deps.passwordResets.markUsed(user.id, nowIso))) return invalid;
	await deps.users.save({
		...user,
		passwordHash: await deps.hashPassword(input.newPassword),
	});
	await deps.sessionRevocations.deleteAllByUserId(user.id);
	return { ok: true as const };
}
