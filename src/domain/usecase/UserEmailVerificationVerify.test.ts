import { describe, expect, it } from "vitest";
import { UserEmailVerificationVerify } from "./UserEmailVerificationVerify";
import type { UserEmailVerification } from "../entity/UserEmailVerification";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";

class InMemoryUserEmailVerificationRepository
	implements UserEmailVerificationRepository
{
	readonly rows = new Map<string, UserEmailVerification>();
	constructor(rows: UserEmailVerification[] = []) {
		for (const row of rows) this.rows.set(row.id, row);
	}
	async findLatestByEmail(email: string) {
		const matches = [...this.rows.values()]
			.filter((row) => row.email === email)
			.sort((a, b) => b.lastSentAtIso.localeCompare(a.lastSentAtIso));
		return matches[0] ?? null;
	}
	async save(verification: UserEmailVerification) {
		this.rows.set(verification.id, verification);
	}
	async markUsed(id: string, usedAtIso: string) {
		const row = this.rows.get(id);
		if (!row || row.usedAtIso !== null) return false;
		this.rows.set(id, { ...row, usedAtIso });
		return true;
	}
	async recordFailedAttempt(id: string, maxFailedAttemptCount: number) {
		const row = this.rows.get(id);
		if (
			!row ||
			row.usedAtIso !== null ||
			row.failedAttemptCount >= maxFailedAttemptCount
		)
			return null;
		const failedAttemptCount = row.failedAttemptCount + 1;
		this.rows.set(id, { ...row, failedAttemptCount });
		return failedAttemptCount;
	}
}

const clockAt = (nowIso: string) => ({ nowIso: () => nowIso });

const withinExpiry = "2026-01-01T00:05:00.000Z";

const sentRow: UserEmailVerification = {
	id: "verification-1",
	email: "owner@example.com",
	codeHash: "hash:123456",
	expiresAtIso: "2026-01-01T00:10:00.000Z",
	lastSentAtIso: "2026-01-01T00:00:00.000Z",
	failedAttemptCount: 0,
	usedAtIso: null,
	signedUpAtIso: null,
};

const verifyDeps = (
	verifications: InMemoryUserEmailVerificationRepository,
	nowIso: string,
) => ({
	verifications,
	clock: clockAt(nowIso),
	hashCode: (code: string) => `hash:${code}`,
});

describe("UserEmailVerificationVerify", () => {
	it.each([
		[
			"no verification was requested for the email",
			[] as UserEmailVerification[],
			withinExpiry,
			"123456",
			"notRequested",
		],
		[
			"the code has expired",
			[sentRow],
			"2026-01-01T00:10:01.000Z",
			"123456",
			"codeExpired",
		],
		[
			"the code was already used",
			[{ ...sentRow, usedAtIso: "2026-01-01T00:02:00.000Z" }],
			withinExpiry,
			"123456",
			"codeUsed",
		],
		[
			"five wrong attempts already locked the code",
			[{ ...sentRow, failedAttemptCount: 5 }],
			withinExpiry,
			"123456",
			"codeLocked",
		],
		[
			"the code does not match",
			[sentRow],
			withinExpiry,
			"000000",
			"codeMismatch",
		],
	])(
		"returns the reason when %s",
		async (_label, rows, nowIso, code, reason) => {
			const verifications = new InMemoryUserEmailVerificationRepository(rows);
			expect(
				await UserEmailVerificationVerify(verifyDeps(verifications, nowIso), {
					email: "owner@example.com",
					code,
				}),
			).toEqual({ ok: false, reason });
		},
	);

	it("succeeds with the correct code and sets the use time on the row", async () => {
		const verifications = new InMemoryUserEmailVerificationRepository([
			sentRow,
		]);
		expect(
			await UserEmailVerificationVerify(
				verifyDeps(verifications, withinExpiry),
				{ email: "owner@example.com", code: "123456" },
			),
		).toEqual({ ok: true, userEmailVerificationId: "verification-1" });
		expect(
			await verifications.findLatestByEmail("owner@example.com"),
		).toMatchObject({ usedAtIso: withinExpiry });
	});

	it("refuses the same correct code a second time with codeUsed", async () => {
		const verifications = new InMemoryUserEmailVerificationRepository([
			sentRow,
		]);
		const deps = verifyDeps(verifications, withinExpiry);
		await UserEmailVerificationVerify(deps, {
			email: "owner@example.com",
			code: "123456",
		});
		expect(
			await UserEmailVerificationVerify(deps, {
				email: "owner@example.com",
				code: "123456",
			}),
		).toEqual({ ok: false, reason: "codeUsed" });
	});

	it("still accepts the correct code after four wrong attempts", async () => {
		const verifications = new InMemoryUserEmailVerificationRepository([
			sentRow,
		]);
		const deps = verifyDeps(verifications, withinExpiry);
		for (let attempt = 0; attempt < 4; attempt += 1)
			expect(
				await UserEmailVerificationVerify(deps, {
					email: "owner@example.com",
					code: "000000",
				}),
			).toEqual({ ok: false, reason: "codeMismatch" });
		expect(
			await UserEmailVerificationVerify(deps, {
				email: "owner@example.com",
				code: "123456",
			}),
		).toEqual({ ok: true, userEmailVerificationId: "verification-1" });
	});

	it("returns codeMismatch for attempts 1 to 4, codeLocked for attempt 5, and codeLocked for every later attempt", async () => {
		const verifications = new InMemoryUserEmailVerificationRepository([
			sentRow,
		]);
		const deps = verifyDeps(verifications, withinExpiry);
		const wrongAttempt = () =>
			UserEmailVerificationVerify(deps, {
				email: "owner@example.com",
				code: "000000",
			});
		const firstFour = [];
		for (let attempt = 0; attempt < 4; attempt += 1)
			firstFour.push(await wrongAttempt());
		expect(firstFour).toEqual(
			Array(4).fill({ ok: false, reason: "codeMismatch" }),
		);
		expect(await wrongAttempt()).toEqual({ ok: false, reason: "codeLocked" });
		expect(
			await UserEmailVerificationVerify(deps, {
				email: "owner@example.com",
				code: "123456",
			}),
		).toEqual({ ok: false, reason: "codeLocked" });
		expect(await wrongAttempt()).toEqual({ ok: false, reason: "codeLocked" });
	});
});
