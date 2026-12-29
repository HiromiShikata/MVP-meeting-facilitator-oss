import { describe, expect, it } from "vitest";
import type { UserTwoFactorDisableAttempt } from "../entity/UserTwoFactorDisableAttempt";
import type { UserTwoFactorDisableAttemptRepository } from "./adapter-interface/repository/UserTwoFactorDisableAttemptRepository";
import {
	UserTwoFactorDisableFailureRecord,
	UserTwoFactorDisableFailuresClear,
	UserTwoFactorDisableLocked,
} from "./UserTwoFactorDisableLockout";

class InMemoryDisableAttempts implements UserTwoFactorDisableAttemptRepository {
	readonly rows = new Map<string, UserTwoFactorDisableAttempt>();
	async findByUserId(userId: string) {
		return this.rows.get(userId) ?? null;
	}
	async save(attempt: UserTwoFactorDisableAttempt) {
		this.rows.set(attempt.userId, attempt);
	}
	async deleteByUserId(userId: string) {
		this.rows.delete(userId);
	}
}

const clockAt = (nowIso: string) => ({ nowIso: () => nowIso });
const lockoutAt = (nowIso: string, attempts: InMemoryDisableAttempts) => ({
	attempts,
	clock: clockAt(nowIso),
});

describe("two-factor disable lockout", () => {
	it.each([
		{ failures: 4, lockedAfterFive: false },
		{ failures: 5, lockedAfterFive: true },
	])(
		"after $failures wrong attempts locked is $lockedAfterFive",
		async ({ failures, lockedAfterFive }) => {
			const attempts = new InMemoryDisableAttempts();
			const deps = lockoutAt("2026-12-25T00:00:00.000Z", attempts);
			for (let attempt = 0; attempt < failures; attempt++)
				await UserTwoFactorDisableFailureRecord(deps, "user-a");
			expect(await UserTwoFactorDisableLocked(deps, "user-a")).toBe(
				lockedAfterFive,
			);
		},
	);

	it.each([
		{
			label: "still locked 14 minutes after the fifth wrong attempt",
			checkAt: "2026-12-25T00:14:00.000Z",
			locked: true,
		},
		{
			label: "unlocked 15 minutes after the fifth wrong attempt",
			checkAt: "2026-12-25T00:15:00.000Z",
			locked: false,
		},
	])("$label", async ({ checkAt, locked }) => {
		const attempts = new InMemoryDisableAttempts();
		const failedAt = lockoutAt("2026-12-25T00:00:00.000Z", attempts);
		for (let attempt = 0; attempt < 5; attempt++)
			await UserTwoFactorDisableFailureRecord(failedAt, "user-a");
		expect(
			await UserTwoFactorDisableLocked(lockoutAt(checkAt, attempts), "user-a"),
		).toBe(locked);
	});

	it("a correct disable clears earlier wrong attempts", async () => {
		const attempts = new InMemoryDisableAttempts();
		const deps = lockoutAt("2026-12-25T00:00:00.000Z", attempts);
		for (let attempt = 0; attempt < 4; attempt++)
			await UserTwoFactorDisableFailureRecord(deps, "user-a");
		await UserTwoFactorDisableFailuresClear(deps, "user-a");
		await UserTwoFactorDisableFailureRecord(deps, "user-a");
		expect(await UserTwoFactorDisableLocked(deps, "user-a")).toBe(false);
	});

	it("keeps each user's count separate", async () => {
		const attempts = new InMemoryDisableAttempts();
		const deps = lockoutAt("2026-12-25T00:00:00.000Z", attempts);
		for (let attempt = 0; attempt < 5; attempt++)
			await UserTwoFactorDisableFailureRecord(deps, "user-a");
		expect(await UserTwoFactorDisableLocked(deps, "user-b")).toBe(false);
	});
});
