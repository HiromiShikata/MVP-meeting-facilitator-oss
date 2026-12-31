import { describe, expect, it } from "vitest";
import type { UserEmailVerification } from "../entity/UserEmailVerification";
import { InMemoryUserEmailVerificationRepository } from "./testDoubles";
import { UserEmailVerificationVerify } from "./UserEmailVerificationVerify";

// Each read yields control before it returns the row it read, as a database round trip does.
class YieldingUserEmailVerificationRepository extends InMemoryUserEmailVerificationRepository {
	override async findLatestByEmail(email: string) {
		const verification = await super.findLatestByEmail(email);
		await Promise.resolve();
		return verification;
	}
}

const email = "owner@example.com";
const nowIso = "2026-01-01T00:05:00.000Z";

const sentRow: UserEmailVerification = {
	id: "verification-1",
	email,
	codeHash: "hash:123456",
	expiresAtIso: "2026-01-01T00:10:00.000Z",
	lastSentAtIso: "2026-01-01T00:00:00.000Z",
	failedAttemptCount: 0,
	usedAtIso: null,
	signedUpAtIso: null,
};

const deps = (
	verifications: InMemoryUserEmailVerificationRepository,
	hashedCodes: string[],
) => ({
	verifications,
	clock: { nowIso: () => nowIso },
	hashCode: (code: string) => {
		hashedCodes.push(code);
		return `hash:${code}`;
	},
});

describe("UserEmailVerificationVerify under simultaneous requests", () => {
	it("compares at most five codes when twenty wrong codes arrive at once", async () => {
		const verifications = new YieldingUserEmailVerificationRepository([
			sentRow,
		]);
		const hashedCodes: string[] = [];
		const results = await Promise.all(
			Array.from({ length: 20 }, (_, index) =>
				UserEmailVerificationVerify(deps(verifications, hashedCodes), {
					email,
					code: `00${String(index).padStart(4, "0")}`,
				}),
			),
		);
		expect(hashedCodes.length).toBeLessThanOrEqual(5);
		expect(results.some((result) => result.ok)).toBe(false);
	});
});

describe("UserEmailVerificationVerify one-time use under simultaneous requests", () => {
	it("accepts the correct code exactly once when four identical requests arrive at once", async () => {
		const verifications = new YieldingUserEmailVerificationRepository([
			sentRow,
		]);
		const hashedCodes: string[] = [];
		const results = await Promise.all(
			Array.from({ length: 4 }, () =>
				UserEmailVerificationVerify(deps(verifications, hashedCodes), {
					email,
					code: "123456",
				}),
			),
		);
		expect(results.filter((result) => result.ok)).toHaveLength(1);
		expect(
			results
				.filter((result) => !result.ok)
				.every((result) => result.reason === "codeUsed"),
		).toBe(true);
	});
});
