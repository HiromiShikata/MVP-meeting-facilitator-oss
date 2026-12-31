import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { UserPasswordReset } from "../../../domain/entity/UserPasswordReset";
import { D1UserPasswordResetRepository } from "./D1UserPasswordResetRepository";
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

const resetOf = (overrides: Partial<UserPasswordReset>): UserPasswordReset => ({
	userId: "u1",
	codeHash: "hash:u1:123456",
	expiresAtIso: "2026-01-01T00:10:00.000Z",
	failedAttempts: 0,
	usedAtIso: null,
	...overrides,
});

const storedAttempts = (raw: DatabaseSync): number =>
	(
		raw
			.prepare(
				"SELECT failed_attempts FROM user_password_resets WHERE user_id = ?",
			)
			.get("u1") as { failed_attempts: number }
	).failed_attempts;

describe("D1UserPasswordResetRepository.recordFailedAttempt", () => {
	it("increments the count only while it is below the limit and the code is unused", async () => {
		const cases: Array<{
			name: string;
			saved: Partial<UserPasswordReset>;
			expectedResult: number | null;
			expectedStoredAttempts: number;
		}> = [
			{
				name: "below the limit",
				saved: { failedAttempts: 4 },
				expectedResult: 5,
				expectedStoredAttempts: 5,
			},
			{
				name: "at the limit",
				saved: { failedAttempts: 5 },
				expectedResult: null,
				expectedStoredAttempts: 5,
			},
			{
				name: "already used",
				saved: {
					failedAttempts: 1,
					usedAtIso: "2026-01-01T00:01:00.000Z",
				},
				expectedResult: null,
				expectedStoredAttempts: 1,
			},
		];
		for (const testCase of cases) {
			const { raw, db } = createDatabase();
			const repository = new D1UserPasswordResetRepository(db);
			await repository.save(resetOf(testCase.saved));
			expect(await repository.recordFailedAttempt("u1", 5), testCase.name).toBe(
				testCase.expectedResult,
			);
			expect(storedAttempts(raw), testCase.name).toBe(
				testCase.expectedStoredAttempts,
			);
		}
	});
});

describe("D1UserPasswordResetRepository.markUsed", () => {
	it("marks an unused reset once and changes no row on the second call", async () => {
		const { raw, db } = createDatabase();
		const repository = new D1UserPasswordResetRepository(db);
		await repository.save(resetOf({}));
		expect([
			await repository.markUsed("u1", "2026-01-01T00:05:00.000Z"),
			await repository.markUsed("u1", "2026-01-01T00:06:00.000Z"),
		]).toEqual([true, false]);
		expect(
			(
				raw
					.prepare(
						"SELECT used_at_iso FROM user_password_resets WHERE user_id = ?",
					)
					.get("u1") as { used_at_iso: string }
			).used_at_iso,
		).toBe("2026-01-01T00:05:00.000Z");
	});
});
