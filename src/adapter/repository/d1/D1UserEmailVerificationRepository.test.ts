import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { UserEmailVerification } from "../../../domain/entity/UserEmailVerification";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";
import { D1UserEmailVerificationRepository } from "./D1UserEmailVerificationRepository";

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
	id: string,
	email: string,
	expiresAtIso: string,
	signedUpAtIso: string | null,
): UserEmailVerification => ({
	id,
	email,
	codeHash: "code-hash",
	expiresAtIso,
	lastSentAtIso: expiresAtIso,
	failedAttemptCount: 0,
	usedAtIso: null,
	signedUpAtIso,
});

const idsOf = (raw: DatabaseSync): string[] =>
	(
		raw
			.prepare("SELECT id FROM user_email_verifications ORDER BY id")
			.all() as Array<{ id: string }>
	).map((row) => row.id);

describe("D1UserEmailVerificationRepository purge methods", () => {
	it("deletes the rows whose email equals a given email in any letter case, and leaves the rest", async () => {
		const { raw, db } = createDatabase();
		const repository = new D1UserEmailVerificationRepository(db);
		await repository.save(
			verificationOf(
				"mixed",
				"Mixed@Example.test",
				"2027-03-01T00:00:00.000Z",
				null,
			),
		);
		await repository.save(
			verificationOf(
				"other",
				"grace@example.test",
				"2027-03-01T00:00:00.000Z",
				null,
			),
		);

		await repository.deleteByEmails(["mixed@EXAMPLE.test"]);

		expect(idsOf(raw)).toEqual(["other"]);
	});

	it("deletes nothing when given no emails", async () => {
		const { raw, db } = createDatabase();
		const repository = new D1UserEmailVerificationRepository(db);
		await repository.save(
			verificationOf(
				"kept",
				"grace@example.test",
				"2027-03-01T00:00:00.000Z",
				null,
			),
		);

		await repository.deleteByEmails([]);

		expect(idsOf(raw)).toEqual(["kept"]);
	});

	it("deletes an expired row that did not lead to a sign-up only when its expiry is at or before the cutoff, and keeps every row that led to a sign-up", async () => {
		const { raw, db } = createDatabase();
		const repository = new D1UserEmailVerificationRepository(db);
		const cutoffIso = "2027-03-27T12:00:00.000Z";
		const cases: Array<{
			id: string;
			expiresAtIso: string;
			signedUpAtIso: string | null;
			deleted: boolean;
		}> = [
			{
				id: "unsigned-expiry-at-cutoff",
				expiresAtIso: "2027-03-27T12:00:00.000Z",
				signedUpAtIso: null,
				deleted: true,
			},
			{
				id: "unsigned-expiry-1ms-after-cutoff",
				expiresAtIso: "2027-03-27T12:00:00.001Z",
				signedUpAtIso: null,
				deleted: false,
			},
			{
				id: "unsigned-expired-long-ago",
				expiresAtIso: "2026-01-01T00:00:00.000Z",
				signedUpAtIso: null,
				deleted: true,
			},
			{
				id: "signed-up-expired-long-ago",
				expiresAtIso: "2026-01-01T00:00:00.000Z",
				signedUpAtIso: "2026-01-01T00:01:00.000Z",
				deleted: false,
			},
		];
		for (const item of cases)
			await repository.save(
				verificationOf(
					item.id,
					`${item.id}@example.test`,
					item.expiresAtIso,
					item.signedUpAtIso,
				),
			);
		expect(idsOf(raw)).toHaveLength(cases.length);

		await repository.deleteExpiredWithoutSignUpBefore(cutoffIso);

		expect(idsOf(raw)).toEqual(
			cases
				.filter((item) => !item.deleted)
				.map((item) => item.id)
				.sort(),
		);
	});

	it("deletes more emails than one IN-list statement holds, in any letter case", async () => {
		const { raw, db } = createDatabase();
		const repository = new D1UserEmailVerificationRepository(db);
		const emails = Array.from(
			{ length: 150 },
			(_, index) => `user${index}@example.test`,
		);
		for (const [index, email] of emails.entries())
			await repository.save(
				verificationOf(`row-${index}`, email, "2027-03-01T00:00:00.000Z", null),
			);
		await repository.save(
			verificationOf(
				"kept",
				"kept@example.test",
				"2027-03-01T00:00:00.000Z",
				null,
			),
		);

		await repository.deleteByEmails(emails.map((email) => email.toUpperCase()));

		expect(idsOf(raw)).toEqual(["kept"]);
	});
});
