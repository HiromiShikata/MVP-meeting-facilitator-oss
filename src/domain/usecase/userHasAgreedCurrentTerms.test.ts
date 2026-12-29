import { describe, expect, it } from "vitest";
import { userHasAgreedCurrentTerms } from "./userHasAgreedCurrentTerms";
import type { TermsDocumentVersion } from "../entity/TermsDocumentVersion";
import type { TermsDocumentKind } from "../entity/TermsDocument";
import type { UserTermsDocumentVersion } from "../entity/UserTermsDocumentVersion";
import type { TermsDocumentVersionRepository } from "./adapter-interface/repository/TermsDocumentVersionRepository";
import type { UserTermsDocumentVersionRepository } from "./adapter-interface/repository/UserTermsDocumentVersionRepository";

class InMemoryTermsDocumentVersionRepository
	implements TermsDocumentVersionRepository
{
	readonly rows = new Map<string, TermsDocumentVersion>();
	constructor(rows: TermsDocumentVersion[] = []) {
		for (const row of rows) this.rows.set(row.id, row);
	}
	async findCurrent(kind: TermsDocumentKind, nowIso: string) {
		const matches = [...this.rows.values()]
			.filter((row) => row.kind === kind && row.effectiveFromIso <= nowIso)
			.sort((a, b) => b.effectiveFromIso.localeCompare(a.effectiveFromIso));
		return matches[0] ?? null;
	}
	async save(version: TermsDocumentVersion) {
		this.rows.set(version.id, version);
	}
}

class InMemoryUserTermsDocumentVersionRepository
	implements UserTermsDocumentVersionRepository
{
	readonly rows: UserTermsDocumentVersion[];
	constructor(rows: UserTermsDocumentVersion[] = []) {
		this.rows = [...rows];
	}
	async save(record: UserTermsDocumentVersion) {
		this.rows.push(record);
	}
	async findByUserId(userId: string) {
		return this.rows.filter((row) => row.userId === userId);
	}
}

const termsOfServiceFirst = {
	id: "terms-of-service-1",
	kind: "termsOfService",
	markdownBody: "準備中の版",
	effectiveFromIso: "2025-01-01T00:00:00.000Z",
} satisfies TermsDocumentVersion;

const termsOfServiceSecond = {
	id: "terms-of-service-2",
	kind: "termsOfService",
	markdownBody: "準備中の版",
	effectiveFromIso: "2026-06-01T00:00:00.000Z",
} satisfies TermsDocumentVersion;

const privacyPolicyFirst = {
	id: "privacy-policy-1",
	kind: "privacyPolicy",
	markdownBody: "準備中の版",
	effectiveFromIso: "2025-01-01T00:00:00.000Z",
} satisfies TermsDocumentVersion;

const specifiedCommercialTransactionsFirst = {
	id: "specified-commercial-transactions-1",
	kind: "specifiedCommercialTransactions",
	markdownBody: "準備中の版",
	effectiveFromIso: "2025-01-01T00:00:00.000Z",
} satisfies TermsDocumentVersion;

const agreement = (userId: string, termsDocumentVersionId: string) => ({
	userId,
	termsDocumentVersionId,
	agreedAtIso: "2025-02-01T00:00:00.000Z",
});

const allFirst = [
	termsOfServiceFirst.id,
	privacyPolicyFirst.id,
	specifiedCommercialTransactionsFirst.id,
];

const versions = [
	termsOfServiceFirst,
	termsOfServiceSecond,
	privacyPolicyFirst,
	specifiedCommercialTransactionsFirst,
];

describe("userHasAgreedCurrentTerms", () => {
	it.each([
		[
			"every current version is agreed",
			"2026-01-01T00:00:00.000Z",
			allFirst,
			true,
		],
		[
			"a newer termsOfService became current and only the earlier one is agreed",
			"2026-07-01T00:00:00.000Z",
			allFirst,
			false,
		],
		[
			"the newer termsOfService became current and is agreed",
			"2026-07-01T00:00:00.000Z",
			[
				termsOfServiceSecond.id,
				privacyPolicyFirst.id,
				specifiedCommercialTransactionsFirst.id,
			],
			true,
		],
		[
			"a version that is not yet effective is not current",
			"2025-06-01T00:00:00.000Z",
			allFirst,
			true,
		],
		[
			"one of the three kinds is not agreed",
			"2026-01-01T00:00:00.000Z",
			[termsOfServiceFirst.id, privacyPolicyFirst.id],
			false,
		],
		["nothing is agreed", "2026-01-01T00:00:00.000Z", [], false],
	])(
		"returns the expected result when %s",
		async (_label, nowIso, agreedVersionIds, expected) => {
			const termsDocumentVersions = new InMemoryTermsDocumentVersionRepository(
				versions,
			);
			const userTermsDocumentVersions =
				new InMemoryUserTermsDocumentVersionRepository(
					agreedVersionIds.map((id) => agreement("user-1", id)),
				);
			expect(
				await userHasAgreedCurrentTerms(
					{ termsDocumentVersions, userTermsDocumentVersions },
					"user-1",
					nowIso,
				),
			).toBe(expected);
		},
	);

	it("does not count another user's agreement", async () => {
		const termsDocumentVersions = new InMemoryTermsDocumentVersionRepository(
			versions,
		);
		const userTermsDocumentVersions =
			new InMemoryUserTermsDocumentVersionRepository(
				allFirst.map((id) => agreement("user-other", id)),
			);
		expect(
			await userHasAgreedCurrentTerms(
				{ termsDocumentVersions, userTermsDocumentVersions },
				"user-1",
				"2026-01-01T00:00:00.000Z",
			),
		).toBe(false);
	});
});
