import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { UserLoginChallenge } from "../../../domain/entity/UserLoginChallenge";
import { D1UserLoginChallengeRepository } from "./D1UserLoginChallengeRepository";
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

const challengeOf = (
	overrides: Partial<UserLoginChallenge>,
): UserLoginChallenge => ({
	tokenHash: "hash:challenge-token",
	userId: "u1",
	tenantId: "t1",
	expiresAtIso: "2026-01-01T00:10:00.000Z",
	failedAttempts: 0,
	usedAtIso: null,
	...overrides,
});

const storedAttempts = (raw: DatabaseSync): number =>
	(
		raw
			.prepare(
				"SELECT failed_attempts FROM user_login_challenges WHERE token_hash = ?",
			)
			.get("hash:challenge-token") as { failed_attempts: number }
	).failed_attempts;

describe("D1UserLoginChallengeRepository.recordFailedAttempt", () => {
	it("increments the count only while it is below the limit and the challenge is unused", async () => {
		const cases: Array<{
			name: string;
			saved: Partial<UserLoginChallenge>;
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
			const repository = new D1UserLoginChallengeRepository(db);
			await repository.save(challengeOf(testCase.saved));
			expect(
				await repository.recordFailedAttempt("hash:challenge-token", 5),
				testCase.name,
			).toBe(testCase.expectedResult);
			expect(storedAttempts(raw), testCase.name).toBe(
				testCase.expectedStoredAttempts,
			);
		}
	});
});

describe("D1UserLoginChallengeRepository.markUsed", () => {
	it("marks an unused challenge once and changes no row on the second call", async () => {
		const { raw, db } = createDatabase();
		const repository = new D1UserLoginChallengeRepository(db);
		await repository.save(challengeOf({}));
		expect([
			await repository.markUsed(
				"hash:challenge-token",
				"2026-01-01T00:05:00.000Z",
			),
			await repository.markUsed(
				"hash:challenge-token",
				"2026-01-01T00:06:00.000Z",
			),
		]).toEqual([true, false]);
		expect(
			(
				raw
					.prepare(
						"SELECT used_at_iso FROM user_login_challenges WHERE token_hash = ?",
					)
					.get("hash:challenge-token") as { used_at_iso: string }
			).used_at_iso,
		).toBe("2026-01-01T00:05:00.000Z");
	});
});
