import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { UserEmailVerification } from "../../../domain/entity/UserEmailVerification";
import { D1UserEmailVerificationRepository } from "./D1UserEmailVerificationRepository";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { raw: database, db: createNodeSqliteDatabase(database) };
};

const verificationOf = (
	overrides: Partial<UserEmailVerification>,
): UserEmailVerification => ({
	id: "verification-1",
	email: "owner@example.com",
	codeHash: "hash:123456",
	expiresAtIso: "2026-01-01T00:10:00.000Z",
	lastSentAtIso: "2026-01-01T00:00:00.000Z",
	failedAttemptCount: 0,
	usedAtIso: null,
	signedUpAtIso: null,
	...overrides,
});

const storedCount = (raw: DatabaseSync): number =>
	(
		raw
			.prepare(
				"SELECT failed_attempt_count FROM user_email_verifications WHERE id = ?",
			)
			.get("verification-1") as { failed_attempt_count: number }
	).failed_attempt_count;

describe("D1UserEmailVerificationRepository.recordFailedAttempt", () => {
	it("increments the count only while it is below the limit and the code is unused", async () => {
		const cases: Array<{
			name: string;
			saved: Partial<UserEmailVerification>;
			expectedResult: number | null;
			expectedStoredCount: number;
		}> = [
			{
				name: "below the limit",
				saved: { failedAttemptCount: 4 },
				expectedResult: 5,
				expectedStoredCount: 5,
			},
			{
				name: "at the limit",
				saved: { failedAttemptCount: 5 },
				expectedResult: null,
				expectedStoredCount: 5,
			},
			{
				name: "already used",
				saved: {
					failedAttemptCount: 1,
					usedAtIso: "2026-01-01T00:01:00.000Z",
				},
				expectedResult: null,
				expectedStoredCount: 1,
			},
		];
		for (const testCase of cases) {
			const { raw, db } = createDatabase();
			const repository = new D1UserEmailVerificationRepository(db);
			await repository.save(verificationOf(testCase.saved));
			expect(
				await repository.recordFailedAttempt("verification-1", 5),
				testCase.name,
			).toBe(testCase.expectedResult);
			expect(storedCount(raw), testCase.name).toBe(
				testCase.expectedStoredCount,
			);
		}
	});
});

describe("D1UserEmailVerificationRepository.markUsed", () => {
	it("marks an unused verification once and changes no row on the second call", async () => {
		const { raw, db } = createDatabase();
		const repository = new D1UserEmailVerificationRepository(db);
		await repository.save(verificationOf({}));
		expect([
			await repository.markUsed("verification-1", "2026-01-01T00:05:00.000Z"),
			await repository.markUsed("verification-1", "2026-01-01T00:06:00.000Z"),
		]).toEqual([true, false]);
		expect(
			(
				raw
					.prepare(
						"SELECT used_at_iso FROM user_email_verifications WHERE id = ?",
					)
					.get("verification-1") as { used_at_iso: string }
			).used_at_iso,
		).toBe("2026-01-01T00:05:00.000Z");
	});
});
