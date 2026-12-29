import { describe, expect, it } from "vitest";
import { UserPasswordResetConfirm } from "./UserPasswordResetConfirm";
import {
	FixedClock,
	InMemorySessionRepository,
	InMemoryUserPasswordResetRepository,
	InMemoryUserRepository,
} from "./testing/inMemoryRepositories";
import type { User } from "../entity/User";
import type { Session } from "../entity/Session";
import type { UserPasswordReset } from "../entity/UserPasswordReset";

const user: User = {
	id: "u1",
	tenantId: "t1",
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	organizationId: null,
	status: "active",
	passwordHash: "hash:old",
};

const pending = (
	overrides: Partial<UserPasswordReset> = {},
): UserPasswordReset => ({
	userId: "u1",
	codeHash: "hash:u1:123456",
	expiresAtIso: "2026-01-01T00:10:00.000Z",
	failedAttempts: 0,
	usedAtIso: null,
	...overrides,
});

const session = (tokenHash: string, userId: string): Session => ({
	tokenHash,
	userId,
	tenantId: "t1",
	expiresAtIso: "2026-01-02T00:00:00.000Z",
});

const setup = (
	reset: UserPasswordReset | null,
	nowIso = "2026-01-01T00:05:00.000Z",
	users: User[] = [user],
) => {
	const passwordResets = new InMemoryUserPasswordResetRepository();
	if (reset) passwordResets.rows.set(reset.userId, reset);
	const usersRepository = new InMemoryUserRepository(users);
	const sessions = new InMemorySessionRepository();
	return {
		passwordResets,
		usersRepository,
		sessions,
		deps: {
			users: usersRepository,
			passwordResets,
			sessionRevocations: sessions,
			clock: new FixedClock(nowIso),
			hashToken: async (value: string) => `hash:${value}`,
			hashPassword: async (value: string) => `new:${value}`,
		},
	};
};

describe("UserPasswordResetConfirm", () => {
	it("changes the password once, consumes the code and revokes every session of the user", async () => {
		const { deps, passwordResets, usersRepository, sessions } = setup(
			pending(),
		);
		await sessions.save(session("s-a", "u1"));
		await sessions.save(session("s-b", "u1"));
		await sessions.save(session("s-other", "u2"));

		const result = await UserPasswordResetConfirm(deps, {
			email: "aoyama.hanako@platform.example",
			code: "123456",
			newPassword: "new-password",
		});

		expect(result).toEqual({ ok: true });
		expect((await usersRepository.findById("u1"))?.passwordHash).toBe(
			"new:new-password",
		);
		expect((await passwordResets.findByUserId("u1"))?.usedAtIso).toBe(
			"2026-01-01T00:05:00.000Z",
		);
		expect(sessions.rows.has("s-a")).toBe(false);
		expect(sessions.rows.has("s-b")).toBe(false);
		expect(sessions.rows.has("s-other")).toBe(true);

		expect(
			await UserPasswordResetConfirm(deps, {
				email: "aoyama.hanako@platform.example",
				code: "123456",
				newPassword: "another-password",
			}),
		).toEqual({ ok: false, reason: "invalidResetCode" });
	});

	it.each([
		[
			"a code at its expiry instant",
			"2026-01-01T00:10:00.000Z",
			pending(),
			"123456",
		],
		[
			"a code after its expiry",
			"2026-01-01T00:20:00.000Z",
			pending(),
			"123456",
		],
		[
			"a code already used",
			"2026-01-01T00:05:00.000Z",
			pending({ usedAtIso: "2026-01-01T00:01:00.000Z" }),
			"123456",
		],
		["a wrong code", "2026-01-01T00:05:00.000Z", pending(), "000000"],
		[
			"a correct code after five wrong attempts",
			"2026-01-01T00:05:00.000Z",
			pending({ failedAttempts: 5 }),
			"123456",
		],
	])("rejects %s", async (_label, nowIso, reset, code) => {
		const { deps, usersRepository } = setup(reset, nowIso);
		expect(
			await UserPasswordResetConfirm(deps, {
				email: "aoyama.hanako@platform.example",
				code,
				newPassword: "new-password",
			}),
		).toEqual({ ok: false, reason: "invalidResetCode" });
		expect((await usersRepository.findById("u1"))?.passwordHash).toBe(
			"hash:old",
		);
	});

	it("counts each wrong code and invalidates the code at the fifth wrong attempt", async () => {
		const { deps, passwordResets } = setup(pending());
		for (let attempt = 1; attempt <= 4; attempt += 1)
			await UserPasswordResetConfirm(deps, {
				email: "aoyama.hanako@platform.example",
				code: "000000",
				newPassword: "new-password",
			});
		expect((await passwordResets.findByUserId("u1"))?.failedAttempts).toBe(4);
		await UserPasswordResetConfirm(deps, {
			email: "aoyama.hanako@platform.example",
			code: "000000",
			newPassword: "new-password",
		});
		expect((await passwordResets.findByUserId("u1"))?.failedAttempts).toBe(5);
		expect(
			await UserPasswordResetConfirm(deps, {
				email: "aoyama.hanako@platform.example",
				code: "123456",
				newPassword: "new-password",
			}),
		).toEqual({ ok: false, reason: "invalidResetCode" });
	});

	it("returns the same rejection for an unregistered email", async () => {
		const { deps } = setup(pending());
		expect(
			await UserPasswordResetConfirm(deps, {
				email: "nobody@example.com",
				code: "123456",
				newPassword: "new-password",
			}),
		).toEqual({ ok: false, reason: "invalidResetCode" });
	});

	it("rejects an email registered in two tenants", async () => {
		const { deps } = setup(pending(), "2026-01-01T00:05:00.000Z", [
			user,
			{ ...user, id: "u2", tenantId: "t2" },
		]);
		expect(
			await UserPasswordResetConfirm(deps, {
				email: "aoyama.hanako@platform.example",
				code: "123456",
				newPassword: "new-password",
			}),
		).toEqual({ ok: false, reason: "invalidResetCode" });
	});
});
