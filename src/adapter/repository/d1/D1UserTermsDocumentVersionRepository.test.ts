import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";
import { D1UserTermsDocumentVersionRepository } from "./D1UserTermsDocumentVersionRepository";

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const file of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((name) => name.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", file), "utf8"),
		);
	return database;
};

describe("D1UserTermsDocumentVersionRepository", () => {
	it("keeps the first agreement when the same version is agreed again", async () => {
		const database = createDatabase();
		try {
			const repository = new D1UserTermsDocumentVersionRepository(
				createNodeSqliteDatabase(database),
			);
			await repository.save({
				userId: "user-1",
				termsDocumentVersionId: "terms-tos",
				agreedAtIso: "2026-12-28T00:00:00.000Z",
			});
			await expect(
				repository.save({
					userId: "user-1",
					termsDocumentVersionId: "terms-tos",
					agreedAtIso: "2026-12-29T00:00:00.000Z",
				}),
			).resolves.toBeUndefined();
			expect(await repository.findByUserId("user-1")).toEqual([
				{
					userId: "user-1",
					termsDocumentVersionId: "terms-tos",
					agreedAtIso: "2026-12-28T00:00:00.000Z",
				},
			]);
		} finally {
			database.close();
		}
	});
});
