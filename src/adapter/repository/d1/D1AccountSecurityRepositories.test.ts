import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { UserPasswordReset } from "../../../domain/entity/UserPasswordReset";
import type { UserTwoFactorAuthentication } from "../../../domain/entity/UserTwoFactorAuthentication";
import type { UserLoginChallenge } from "../../../domain/entity/UserLoginChallenge";
import type { Session } from "../../../domain/entity/Session";
import { D1UserPasswordResetRepository } from "./D1UserPasswordResetRepository";
import { D1UserTwoFactorAuthenticationRepository } from "./D1UserTwoFactorAuthenticationRepository";
import { D1UserLoginChallengeRepository } from "./D1UserLoginChallengeRepository";
import { D1SessionRepository } from "./D1SessionRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";

class SqliteD1Database implements D1RepositoryDatabase {
	constructor(private readonly database: DatabaseSync) {}

	prepare(query: string): D1RepositoryStatement {
		const statement = this.database.prepare(query);
		let values: unknown[] = [];
		const bound: D1RepositoryStatement = {
			bind: (...args: unknown[]) => {
				values = args;
				return bound;
			},
			all: async <T = Record<string, unknown>>() => ({
				results: statement.all(...values) as T[],
			}),
			first: async <T = Record<string, unknown>>() =>
				(statement.get(...values) as T | undefined) ?? null,
			run: async () => statement.run(...values),
		};
		return bound;
	}
}

const migratedDatabase = () => {
	const database = new DatabaseSync(":memory:");
	const directory = resolve(process.cwd(), "migrations");
	for (const file of readdirSync(directory)
		.filter((name) => name.endsWith(".sql"))
		.sort())
		database.exec(readFileSync(resolve(directory, file), "utf8"));
	return { database, repositoryDatabase: new SqliteD1Database(database) };
};

describe("account security D1 repositories on migrated schema", () => {
	it("round trips a password reset and replaces it per user", async () => {
		const { database, repositoryDatabase } = migratedDatabase();
		try {
			const repository = new D1UserPasswordResetRepository(repositoryDatabase);
			const first: UserPasswordReset = {
				userId: "u1",
				codeHash: "hash-a",
				expiresAtIso: "2026-01-01T00:10:00.000Z",
				failedAttempts: 0,
				usedAtIso: null,
			};
			await repository.save(first);
			expect(await repository.findByUserId("u1")).toEqual(first);
			const used: UserPasswordReset = {
				...first,
				failedAttempts: 2,
				usedAtIso: "2026-01-01T00:01:00.000Z",
			};
			await repository.save(used);
			expect(await repository.findByUserId("u1")).toEqual(used);
			expect(await repository.findByUserId("nobody")).toBeNull();
		} finally {
			database.close();
		}
	});

	it("round trips a two factor row including its backup code hashes", async () => {
		const { database, repositoryDatabase } = migratedDatabase();
		try {
			const repository = new D1UserTwoFactorAuthenticationRepository(
				repositoryDatabase,
			);
			const row: UserTwoFactorAuthentication = {
				userId: "u1",
				encryptedSecret: "encrypted",
				enabled: true,
				lastUsedTimeStep: 58907520,
				backupCodeHashes: ["hash-a", "hash-b"],
			};
			await repository.save(row);
			expect(await repository.findByUserId("u1")).toEqual(row);
			await repository.save({ ...row, enabled: false, backupCodeHashes: [] });
			expect(await repository.findByUserId("u1")).toEqual({
				...row,
				enabled: false,
				backupCodeHashes: [],
			});
			await repository.deleteByUserId("u1");
			expect(await repository.findByUserId("u1")).toBeNull();
		} finally {
			database.close();
		}
	});

	it("round trips a login challenge and finds it only by token hash", async () => {
		const { database, repositoryDatabase } = migratedDatabase();
		try {
			const repository = new D1UserLoginChallengeRepository(repositoryDatabase);
			const challenge: UserLoginChallenge = {
				tokenHash: "challenge-hash",
				userId: "u1",
				tenantId: "t1",
				expiresAtIso: "2026-01-01T00:05:00.000Z",
				failedAttempts: 1,
				usedAtIso: null,
			};
			await repository.save(challenge);
			expect(await repository.findByTokenHash("challenge-hash")).toEqual(
				challenge,
			);
			expect(await repository.findByTokenHash("other")).toBeNull();
		} finally {
			database.close();
		}
	});

	it("revokes every session of one user only", async () => {
		const { database, repositoryDatabase } = migratedDatabase();
		try {
			const repository = new D1SessionRepository(repositoryDatabase);
			const session = (tokenHash: string, userId: string): Session => ({
				tokenHash,
				userId,
				tenantId: "t1",
				expiresAtIso: "2027-01-01T00:00:00.000Z",
			});
			await repository.save(session("s-a", "u1"));
			await repository.save(session("s-b", "u1"));
			await repository.save(session("s-c", "u2"));
			await repository.deleteAllByUserId("u1");
			expect(await repository.findByTokenHash("s-a")).toBeNull();
			expect(await repository.findByTokenHash("s-b")).toBeNull();
			expect(await repository.findByTokenHash("s-c")).not.toBeNull();
		} finally {
			database.close();
		}
	});
});
