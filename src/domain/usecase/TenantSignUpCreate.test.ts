import { describe, expect, it } from "vitest";
import { TenantSignUpCreate } from "./TenantSignUpCreate";
import { PERMISSION_KEYS } from "../entity/Permission";
import type { Tenant } from "../entity/Tenant";
import type { User } from "../entity/User";
import type { Role } from "../entity/Role";
import type { UserEmailVerification } from "../entity/UserEmailVerification";
import type { TermsDocumentVersion } from "../entity/TermsDocumentVersion";
import type { UserTermsDocumentVersion } from "../entity/UserTermsDocumentVersion";
import type { UserRoleGrant } from "../entity/UserRoleGrant";
import type {
	TenantSignUpRecords,
	TenantSignUpWriter,
} from "./adapter-interface/repository/TenantSignUpWriter";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";
import type { TermsDocumentVersionRepository } from "./adapter-interface/repository/TermsDocumentVersionRepository";
import type { UserTermsDocumentVersionRepository } from "./adapter-interface/repository/UserTermsDocumentVersionRepository";
import type { TermsDocumentKind } from "../entity/TermsDocument";
import {
	FixedClock,
	InMemoryMeetingFacilitatorRepository,
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
} from "./testing/inMemoryRepositories";

const now = "2026-01-01T00:05:00.000Z";

const unverifiedRow: UserEmailVerification = {
	id: "verification-1",
	email: "owner@example.com",
	codeHash: "hash:123456",
	expiresAtIso: "2026-01-01T00:10:00.000Z",
	lastSentAtIso: "2026-01-01T00:00:00.000Z",
	failedAttemptCount: 0,
	usedAtIso: null,
	signedUpAtIso: null,
};

const verifiedRow: UserEmailVerification = {
	...unverifiedRow,
	usedAtIso: "2026-01-01T00:02:00.000Z",
};

const versions = {
	termsOfServiceOld: {
		id: "terms-of-service-1",
		kind: "termsOfService",
		markdownBody: "準備中の版",
		effectiveFromIso: "2025-01-01T00:00:00.000Z",
	},
	termsOfServiceCurrent: {
		id: "terms-of-service-2",
		kind: "termsOfService",
		markdownBody: "準備中の版",
		effectiveFromIso: "2025-06-01T00:00:00.000Z",
	},
	privacyPolicyOld: {
		id: "privacy-policy-1",
		kind: "privacyPolicy",
		markdownBody: "準備中の版",
		effectiveFromIso: "2025-01-01T00:00:00.000Z",
	},
	privacyPolicyCurrent: {
		id: "privacy-policy-2",
		kind: "privacyPolicy",
		markdownBody: "準備中の版",
		effectiveFromIso: "2025-06-01T00:00:00.000Z",
	},
	specifiedCommercialTransactionsOld: {
		id: "specified-commercial-transactions-1",
		kind: "specifiedCommercialTransactions",
		markdownBody: "準備中の版",
		effectiveFromIso: "2025-01-01T00:00:00.000Z",
	},
	specifiedCommercialTransactionsCurrent: {
		id: "specified-commercial-transactions-2",
		kind: "specifiedCommercialTransactions",
		markdownBody: "準備中の版",
		effectiveFromIso: "2025-06-01T00:00:00.000Z",
	},
} satisfies Record<string, TermsDocumentVersion>;

const currentAgreementIds = [
	versions.termsOfServiceCurrent.id,
	versions.privacyPolicyCurrent.id,
	versions.specifiedCommercialTransactionsCurrent.id,
];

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
}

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
	readonly rows: UserTermsDocumentVersion[] = [];
	constructor(private readonly failOnSave = false) {}
	async save(record: UserTermsDocumentVersion) {
		if (this.failOnSave) throw new Error("save failed");
		this.rows.push(record);
	}
	async findByUserId(userId: string) {
		return this.rows.filter((row) => row.userId === userId);
	}
}

type RowsStore = { rows: Map<string, unknown> | unknown[] };

const takeRows = (store: RowsStore) =>
	store.rows instanceof Map ? new Map(store.rows) : [...store.rows];

const putRows = (store: RowsStore, saved: Map<string, unknown> | unknown[]) => {
	if (store.rows instanceof Map) {
		store.rows.clear();
		for (const [key, row] of saved as Map<string, unknown>)
			store.rows.set(key, row);
		return;
	}
	store.rows.splice(0, store.rows.length, ...(saved as unknown[]));
};

const keepRows = <T>(
	store: { rows: Map<string, T> | T[] },
	keep: (row: T) => boolean,
) => {
	const rows = store.rows;
	if (rows instanceof Map) {
		for (const [key, row] of [...rows]) if (!keep(row)) rows.delete(key);
		return;
	}
	rows.splice(0, rows.length, ...rows.filter(keep));
};

class InMemoryTenantSignUpWriter implements TenantSignUpWriter {
	readonly userRoleGrants: UserRoleGrant[] = [];
	constructor(
		private readonly stores: {
			tenants: InMemoryTenantRepository;
			organizations: InMemoryOrganizationRepository;
			facilitators: InMemoryMeetingFacilitatorRepository;
			roles: InMemoryRoleRepository;
			users: InMemoryUserRepository;
			userTermsDocumentVersions: InMemoryUserTermsDocumentVersionRepository;
		},
	) {}
	private allStores(): RowsStore[] {
		return [
			this.stores.tenants,
			this.stores.organizations,
			this.stores.facilitators,
			this.stores.roles,
			this.stores.users,
			this.stores.userTermsDocumentVersions,
			{ rows: this.userRoleGrants },
		];
	}
	async write(records: TenantSignUpRecords) {
		const saved = this.allStores().map(takeRows);
		try {
			await this.stores.tenants.save(records.tenant);
			await this.stores.organizations.replaceAllByTenant(records.tenant.id, [
				records.organization,
			]);
			for (const facilitator of records.facilitators)
				await this.stores.facilitators.save(facilitator);
			await this.stores.roles.save(records.ownerRole);
			await this.stores.users.save(records.user);
			this.userRoleGrants.push(records.userRoleGrant);
			for (const agreement of records.agreements)
				await this.stores.userTermsDocumentVersions.save(agreement);
		} catch (error) {
			const stores = this.allStores();
			for (const [index, store] of stores.entries())
				putRows(store, saved[index]);
			throw error;
		}
	}
	async remove(tenantId: string, userId: string) {
		keepRows(this.stores.tenants, (tenant) => tenant.id !== tenantId);
		keepRows(this.stores.organizations, (row) => row.tenantId !== tenantId);
		keepRows(this.stores.facilitators, (row) => row.tenantId !== tenantId);
		keepRows(this.stores.roles, (row) => row.tenantId !== tenantId);
		keepRows(this.stores.users, (user) => user.id !== userId);
		keepRows(
			this.stores.userTermsDocumentVersions,
			(row) => row.userId !== userId,
		);
		keepRows({ rows: this.userRoleGrants }, (grant) => grant.userId !== userId);
	}
}

class FailingUserRepository extends InMemoryUserRepository {
	async save(): Promise<void> {
		throw new Error("save failed");
	}
}

class FailingRoleRepository extends InMemoryRoleRepository {
	async save(_role: Role): Promise<void> {
		throw new Error("save failed");
	}
}

const allTermsVersions = () =>
	Object.values(versions).map((version) => ({ ...version }));

type Overrides = {
	verifications?: UserEmailVerificationRepository;
	tenants?: InMemoryTenantRepository;
	roles?: InMemoryRoleRepository;
	users?: InMemoryUserRepository;
	userTermsDocumentVersions?: InMemoryUserTermsDocumentVersionRepository;
	contractStartFails?: boolean;
	nowIso?: string;
};

const makeDeps = (overrides: Overrides = {}) => {
	const tenants = overrides.tenants ?? new InMemoryTenantRepository();
	const roles = overrides.roles ?? new InMemoryRoleRepository();
	const users = overrides.users ?? new InMemoryUserRepository();
	const organizations = new InMemoryOrganizationRepository();
	const facilitators = new InMemoryMeetingFacilitatorRepository();
	const verifications =
		overrides.verifications ??
		new InMemoryUserEmailVerificationRepository([verifiedRow]);
	const userTermsDocumentVersions =
		overrides.userTermsDocumentVersions ??
		new InMemoryUserTermsDocumentVersionRepository();
	const contractStarts: { tenantId: string; agreementsAtStart: number }[] = [];
	const signUpWriter = new InMemoryTenantSignUpWriter({
		tenants,
		organizations,
		facilitators,
		roles,
		users,
		userTermsDocumentVersions,
	});
	const deps = {
		verifications,
		tenants,
		roles,
		users,
		organizations,
		facilitators,
		signUpWriter,
		termsDocumentVersions: new InMemoryTermsDocumentVersionRepository(
			allTermsVersions(),
		),
		userTermsDocumentVersions,
		contracts: {
			start: async (tenantId: string) => {
				if (overrides.contractStartFails) throw new Error("start failed");
				contractStarts.push({
					tenantId,
					agreementsAtStart: userTermsDocumentVersions.rows.length,
				});
			},
		},
		clock: new FixedClock(overrides.nowIso ?? now),
		newTenantId: () => "tenant-new",
		newUserId: () => "user-new",
		hashPassword: async (password: string) =>
			`hashed-length:${password.length}`,
	};
	return {
		deps,
		verifications,
		tenants,
		roles,
		users,
		organizations,
		facilitators,
		userTermsDocumentVersions,
		contractStarts,
	};
};

const signUpInput = (
	overrides: Partial<{
		userEmailVerificationId: string;
		email: string;
		companyName: string;
		slug: string;
		agreedTermsDocumentVersionIds: string[];
	}> = {},
) => ({
	userEmailVerificationId: "verification-1",
	email: "owner@example.com",
	companyName: "新しい会社",
	slug: "new-co",
	name: "青山 花子",
	password: "correct-horse-battery",
	agreedTermsDocumentVersionIds: currentAgreementIds,
	...overrides,
});

const expectNothingCreated = async (made: ReturnType<typeof makeDeps>) => {
	expect(await made.tenants.list()).toEqual([]);
	expect(await made.roles.listByTenant("tenant-new")).toEqual([]);
	expect(await made.organizations.listByTenant("tenant-new")).toEqual([]);
	expect(await made.users.listByTenant("tenant-new")).toEqual([]);
	expect(await made.facilitators.listByTenant("tenant-new")).toEqual([]);
	expect(made.userTermsDocumentVersions.rows).toEqual([]);
	expect(made.contractStarts).toEqual([]);
};

describe("TenantSignUpCreate", () => {
	it.each([
		[
			"the verification was never verified (usedAtIso is null)",
			unverifiedRow,
			now,
		],
		[
			"the verification was used after its expiry",
			{ ...unverifiedRow, usedAtIso: "2026-01-01T00:11:00.000Z" },
			"2026-01-01T00:12:00.000Z",
		],
		[
			"the verification was already signed up",
			{ ...verifiedRow, signedUpAtIso: "2026-01-01T00:03:00.000Z" },
			now,
		],
	])("refuses when %s and creates nothing", async (_label, row, nowIso) => {
		const made = makeDeps({
			verifications: new InMemoryUserEmailVerificationRepository([row]),
			nowIso,
		});
		const result = await TenantSignUpCreate(made.deps, signUpInput());
		expect(result.ok).toBe(false);
		await expectNothingCreated(made);
	});

	it("refuses when no verification was requested and creates nothing", async () => {
		const made = makeDeps({
			verifications: new InMemoryUserEmailVerificationRepository([]),
		});
		const result = await TenantSignUpCreate(made.deps, signUpInput());
		expect(result.ok).toBe(false);
		await expectNothingCreated(made);
	});

	it("refuses when the email differs from the verified email and creates nothing", async () => {
		const made = makeDeps();
		const result = await TenantSignUpCreate(
			made.deps,
			signUpInput({ email: "other@example.com" }),
		);
		expect(result.ok).toBe(false);
		await expectNothingCreated(made);
	});

	it("refuses a second sign-up with the same verification and creates nothing new", async () => {
		const made = makeDeps();
		expect(await TenantSignUpCreate(made.deps, signUpInput())).toEqual({
			ok: true,
			tenantId: "tenant-new",
		});
		const second = await TenantSignUpCreate(
			made.deps,
			signUpInput({ slug: "other-co", companyName: "別の会社" }),
		);
		expect(second.ok).toBe(false);
		expect(await made.tenants.list()).toHaveLength(1);
		expect(await made.users.listByTenant("tenant-new")).toHaveLength(1);
		expect(made.contractStarts).toHaveLength(1);
	});

	it.each([
		["slugDuplicated", "taken-slug", "新しい会社"],
		["companyNameEmpty", "new-co", ""],
	])("returns %s and creates nothing", async (reason, slug, companyName) => {
		const made = makeDeps({
			tenants: new InMemoryTenantRepository([
				{
					id: "existing-tenant",
					slug: "taken-slug",
					companyName: "既存の会社",
					mailDomain: null,
					retentionDays: null,
					status: "active",
				} satisfies Tenant,
			]),
		});
		expect(
			await TenantSignUpCreate(made.deps, signUpInput({ slug, companyName })),
		).toEqual({ ok: false, reason });
		expect(await made.users.listByTenant("tenant-new")).toEqual([]);
		expect(made.contractStarts).toEqual([]);
		expect(made.userTermsDocumentVersions.rows).toEqual([]);
	});

	it("creates the tenant, its owner role and the user together, with a hashed password", async () => {
		const made = makeDeps();
		expect(await TenantSignUpCreate(made.deps, signUpInput())).toEqual({
			ok: true,
			tenantId: "tenant-new",
		});
		expect(await made.tenants.findBySlug("new-co")).toMatchObject({
			id: "tenant-new",
			companyName: "新しい会社",
			status: "active",
		});
		expect(await made.roles.listByTenant("tenant-new")).toEqual([
			{
				id: expect.any(String),
				tenantId: "tenant-new",
				name: "Owner",
				fixed: "owner",
				permissions: [...PERMISSION_KEYS],
			} satisfies Role,
		]);
		const [user] = await made.users.listByTenant("tenant-new");
		expect(user).toMatchObject({
			id: "user-new",
			tenantId: "tenant-new",
			name: "青山 花子",
			email: "owner@example.com",
			status: "active",
		} satisfies Partial<User>);
		expect(user?.passwordHash).toBe("hashed-length:21");
		expect(user?.passwordHash).not.toContain("correct-horse-battery");
	});

	it("saves one root organization named after the company", async () => {
		const made = makeDeps();
		await TenantSignUpCreate(made.deps, signUpInput());
		expect(await made.organizations.listByTenant("tenant-new")).toEqual([
			{
				id: expect.any(String),
				tenantId: "tenant-new",
				name: "新しい会社",
				parentId: null,
			},
		]);
	});

	it("saves neutral default facilitators with an empty invite email and no company-specific text", async () => {
		const made = makeDeps();
		await TenantSignUpCreate(made.deps, signUpInput());
		const facilitators = await made.facilitators.listByTenant("tenant-new");
		expect(facilitators).toHaveLength(3);
		for (const facilitator of facilitators) {
			expect(facilitator.inviteEmail).toBe("");
			expect(JSON.stringify(facilitator)).not.toContain("架空商事");
			expect(JSON.stringify(facilitator)).not.toContain("kakuu");
		}
	});

	it("marks the verification as signed up at the current time on success", async () => {
		const made = makeDeps();
		await TenantSignUpCreate(made.deps, signUpInput());
		expect(
			await made.verifications.findLatestByEmail("owner@example.com"),
		).toMatchObject({ signedUpAtIso: now });
	});

	it("records the agreement to each current version with the UTC time, then starts the contract", async () => {
		const made = makeDeps();
		await TenantSignUpCreate(made.deps, signUpInput());
		expect(made.userTermsDocumentVersions.rows).toHaveLength(3);
		expect(
			made.userTermsDocumentVersions.rows
				.map((row) => row.termsDocumentVersionId)
				.sort(),
		).toEqual([...currentAgreementIds].sort());
		for (const row of made.userTermsDocumentVersions.rows)
			expect(row).toEqual({
				userId: "user-new",
				termsDocumentVersionId: expect.any(String),
				agreedAtIso: now,
			});
		expect(made.contractStarts).toEqual([
			{ tenantId: "tenant-new", agreementsAtStart: 3 },
		]);
	});

	it.each([
		[
			"an old termsOfService version",
			[
				versions.termsOfServiceOld.id,
				versions.privacyPolicyCurrent.id,
				versions.specifiedCommercialTransactionsCurrent.id,
			],
		],
		[
			"an old privacyPolicy version",
			[
				versions.termsOfServiceCurrent.id,
				versions.privacyPolicyOld.id,
				versions.specifiedCommercialTransactionsCurrent.id,
			],
		],
		[
			"an old specifiedCommercialTransactions version",
			[
				versions.termsOfServiceCurrent.id,
				versions.privacyPolicyCurrent.id,
				versions.specifiedCommercialTransactionsOld.id,
			],
		],
		["only two of the three kinds", currentAgreementIds.slice(0, 2)],
		["no version at all", []],
	])(
		"refuses an agreement that includes %s and creates nothing",
		async (_label, agreedTermsDocumentVersionIds) => {
			const made = makeDeps();
			const result = await TenantSignUpCreate(
				made.deps,
				signUpInput({ agreedTermsDocumentVersionIds }),
			);
			expect(result.ok).toBe(false);
			await expectNothingCreated(made);
		},
	);

	it.each([
		["the owner role", "roles"],
		["the user", "users"],
		["the agreement record", "userTermsDocumentVersions"],
		["the contract start", "contracts"],
	] as const)(
		"rejects and leaves no tenant, role, organization, user or agreement when %s throws",
		async (_label, failing) => {
			const tenants = new InMemoryTenantRepository();
			const roles =
				failing === "roles"
					? new FailingRoleRepository()
					: new InMemoryRoleRepository();
			const users =
				failing === "users"
					? new FailingUserRepository()
					: new InMemoryUserRepository();
			const made = makeDeps({
				tenants,
				roles,
				users,
				userTermsDocumentVersions:
					failing === "userTermsDocumentVersions"
						? new InMemoryUserTermsDocumentVersionRepository(true)
						: undefined,
				contractStartFails: failing === "contracts",
			});
			await expect(
				TenantSignUpCreate(made.deps, signUpInput()),
			).rejects.toThrow();
			expect(await tenants.list()).toEqual([]);
			expect(await roles.listByTenant("tenant-new")).toEqual([]);
			expect(await made.organizations.listByTenant("tenant-new")).toEqual([]);
			expect(await users.listByTenant("tenant-new")).toEqual([]);
			expect(await made.facilitators.listByTenant("tenant-new")).toEqual([]);
			expect(made.userTermsDocumentVersions.rows).toEqual([]);
		},
	);
});
