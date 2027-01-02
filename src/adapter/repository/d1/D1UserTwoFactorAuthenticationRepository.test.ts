import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { UserTwoFactorAuthentication } from "../../../domain/entity/UserTwoFactorAuthentication";
import { D1UserTwoFactorAuthenticationRepository } from "./D1UserTwoFactorAuthenticationRepository";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return createNodeSqliteDatabase(database);
};

const stored: UserTwoFactorAuthentication = {
	userId: "u1",
	encryptedSecret: "encrypted-secret",
	enabled: true,
	lastUsedTimeStep: null,
	backupCodeHashes: ["hash:a", "hash:b"],
};

describe("D1UserTwoFactorAuthenticationRepository.replaceIfUnchanged", () => {
	it("replaces the state only while the stored last used step and backup codes still match", async () => {
		const repository = new D1UserTwoFactorAuthenticationRepository(
			createDatabase(),
		);
		await repository.save(stored);
		const backupCodeConsumed = { ...stored, backupCodeHashes: ["hash:b"] };
		const timeStepUsed = { ...backupCodeConsumed, lastUsedTimeStep: 5 };
		expect([
			await repository.replaceIfUnchanged(stored, backupCodeConsumed),
			await repository.replaceIfUnchanged(stored, backupCodeConsumed),
			await repository.replaceIfUnchanged(backupCodeConsumed, timeStepUsed),
			await repository.replaceIfUnchanged(backupCodeConsumed, {
				...backupCodeConsumed,
				lastUsedTimeStep: 6,
			}),
		]).toEqual([true, false, true, false]);
		expect(await repository.findByUserId("u1")).toEqual(timeStepUsed);
	});
});
