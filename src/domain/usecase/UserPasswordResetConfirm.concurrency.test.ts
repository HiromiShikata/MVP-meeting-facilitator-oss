import { describe, expect, it } from "vitest";
import type { User } from "../entity/User";
import type { UserPasswordReset } from "../entity/UserPasswordReset";
import { UserPasswordResetConfirm } from "./UserPasswordResetConfirm";
import {
	FixedClock,
	InMemorySessionRepository,
	InMemoryUserPasswordResetRepository,
	InMemoryUserRepository,
} from "./testing/inMemoryRepositories";

// Each read yields control before it returns the row it read, as a database round trip does.
class YieldingUserPasswordResetRepository extends InMemoryUserPasswordResetRepository {
	override async findByUserId(userId: string) {
		const reset = await super.findByUserId(userId);
		await Promise.resolve();
		return reset;
	}
}

const user: User = {
	id: "u1",
	tenantId: "t1",
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	organizationId: null,
	status: "active",
	passwordHash: "hash:old",
};

const pending: UserPasswordReset = {
	userId: "u1",
	codeHash: "hash:u1:123456",
	expiresAtIso: "2026-01-01T00:10:00.000Z",
	failedAttempts: 0,
	usedAtIso: null,
};

const setup = () => {
	const passwordResets = new YieldingUserPasswordResetRepository();
	passwordResets.rows.set(pending.userId, pending);
	const sessions = new InMemorySessionRepository();
	const hashedValues: string[] = [];
	return {
		hashedValues,
		deps: {
			users: new InMemoryUserRepository([user]),
			passwordResets,
			sessionRevocations: sessions,
			clock: new FixedClock("2026-01-01T00:05:00.000Z"),
			hashToken: async (value: string) => {
				hashedValues.push(value);
				return `hash:${value}`;
			},
			hashPassword: async (value: string) => `new:${value}`,
		},
	};
};

describe("UserPasswordResetConfirm under simultaneous requests", () => {
	it("compares at most five codes when twenty wrong codes arrive at once", async () => {
		const { deps, hashedValues } = setup();
		const results = await Promise.all(
			Array.from({ length: 20 }, (_, index) =>
				UserPasswordResetConfirm(deps, {
					email: user.email,
					code: `00${String(index).padStart(4, "0")}`,
					newPassword: "new-secret",
				}),
			),
		);
		expect(
			hashedValues.filter((value) => value.startsWith("u1:")).length,
		).toBeLessThanOrEqual(5);
		expect(results.some((result) => result.ok)).toBe(false);
	});
});

describe("UserPasswordResetConfirm one-time use under simultaneous requests", () => {
	it("accepts the correct code exactly once when four identical requests arrive at once", async () => {
		const { deps } = setup();
		const results = await Promise.all(
			Array.from({ length: 4 }, () =>
				UserPasswordResetConfirm(deps, {
					email: user.email,
					code: "123456",
					newPassword: "new-secret",
				}),
			),
		);
		expect(results.filter((result) => result.ok)).toHaveLength(1);
	});
});
