import { createHash, createHmac } from "node:crypto";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { TermsDocumentVersion } from "../../../domain/entity/TermsDocumentVersion";
import type { UserEmailVerification } from "../../../domain/entity/UserEmailVerification";
import type { UserTermsDocumentVersion } from "../../../domain/entity/UserTermsDocumentVersion";
import type { TermsDocumentKind } from "../../../domain/entity/TermsDocument";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type { TenantSignUpRecords } from "../../../domain/usecase/adapter-interface/repository/TenantSignUpWriter";
import {
	FixedClock,
	InMemoryTenantRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import { createSignUpRoutes, type SignUpRouteDeps } from "./signUpRoutes";

const now = "2026-01-01T00:00:00.000Z";
const code = "123456";

const currentVersions: TermsDocumentVersion[] = [
	{
		id: "terms-of-service-2",
		kind: "termsOfService",
		markdownBody: "準備中の版",
		effectiveFromIso: "2025-06-01T00:00:00.000Z",
	},
	{
		id: "privacy-policy-2",
		kind: "privacyPolicy",
		markdownBody: "準備中の版",
		effectiveFromIso: "2025-06-01T00:00:00.000Z",
	},
	{
		id: "specified-commercial-transactions-2",
		kind: "specifiedCommercialTransactions",
		markdownBody: "準備中の版",
		effectiveFromIso: "2025-06-01T00:00:00.000Z",
	},
];

class MemoryVerificationRepository {
	readonly rows = new Map<string, UserEmailVerification>();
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

class MemoryTermsDocumentVersionRepository {
	constructor(private readonly versions: TermsDocumentVersion[]) {}
	async findCurrent(kind: TermsDocumentKind, nowIso: string) {
		return (
			this.versions
				.filter(
					(version) =>
						version.kind === kind && version.effectiveFromIso <= nowIso,
				)
				.sort((a, b) =>
					b.effectiveFromIso.localeCompare(a.effectiveFromIso),
				)[0] ?? null
		);
	}
	async save(version: TermsDocumentVersion) {
		this.versions.push(version);
	}
}

class MemoryUserTermsDocumentVersionRepository {
	readonly rows: UserTermsDocumentVersion[] = [];
	async save(record: UserTermsDocumentVersion) {
		this.rows.push(record);
	}
	async findByUserId(userId: string) {
		return this.rows.filter((row) => row.userId === userId);
	}
}

const makeHarness = (
	options: {
		versions?: TermsDocumentVersion[];
		authenticatedUserId?: string;
	} = {},
) => {
	const sent: { to: string; subject: string; text: string }[] = [];
	const verifications = new MemoryVerificationRepository();
	const tenants = new InMemoryTenantRepository();
	const sessions: { tokenHash: string; userId: string; tenantId: string }[] =
		[];
	const contractStarts: string[] = [];
	const writtenRecords: TenantSignUpRecords[] = [];
	const mailSender: MailSender = {
		async send(message) {
			sent.push(message);
		},
	};
	const signUpWriter = {
		async write(records: TenantSignUpRecords) {
			writtenRecords.push(records);
			await tenants.save(records.tenant as Tenant);
		},
		async remove() {},
	};
	const termsDocumentVersions = new MemoryTermsDocumentVersionRepository(
		options.versions ?? currentVersions,
	);
	const userTermsDocumentVersions =
		new MemoryUserTermsDocumentVersionRepository();
	const deps: SignUpRouteDeps = {
		auth: {
			requireAuth: async () =>
				options.authenticatedUserId
					? { user: { id: options.authenticatedUserId } }
					: null,
		} as unknown as SignUpRouteDeps["auth"],
		clock: new FixedClock(now),
		sessions: {
			save: async (session: {
				tokenHash: string;
				userId: string;
				tenantId: string;
			}) => {
				sessions.push(session);
			},
		} as unknown as SignUpRouteDeps["sessions"],
		verifications,
		tenants,
		signUpWriter,
		termsDocumentVersions,
		userTermsDocumentVersions,
		contracts: {
			start: async (tenantId: string) => {
				contractStarts.push(tenantId);
			},
		},
		mailSender,
		newId: () => "verification-1",
		newCode: () => code,
		newTenantId: () => "tenant-new",
		newUserId: () => "user-new",
		newSessionToken: () => "session-token-value",
		hashToken: async (value: string) =>
			createHash("sha256").update(value).digest("hex"),
		hashCode: async (value: string) =>
			createHmac("sha256", "test-key").update(value).digest("hex"),
		hashPassword: async (value: string) => `password-digest(${value.length})`,
	};
	const app = new Hono();
	app.route("/", createSignUpRoutes(deps));
	const post = (path: string, body: unknown) =>
		app.request(path, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		});
	return {
		app,
		post,
		sent,
		verifications,
		tenants,
		sessions,
		contractStarts,
		writtenRecords,
		userTermsDocumentVersions,
	};
};

const signUpBody = (overrides: Record<string, unknown> = {}) => ({
	userEmailVerificationId: "verification-1",
	email: "owner@example.com",
	companyName: "新しい会社",
	slug: "new-co",
	name: "青山 花子",
	password: "correct-horse-battery",
	agreedTermsDocumentVersionIds: currentVersions.map((version) => version.id),
	...overrides,
});

describe("sign-up REST routes", () => {
	it("rejects a malformed email without sending a mail", async () => {
		const harness = makeHarness();
		const response = await harness.post("/sign-up/email", {
			email: "not-an-email",
		});
		expect(response.status).toBe(422);
		expect(await response.json()).toEqual({ error: { code: "invalidEmail" } });
		expect(harness.sent).toEqual([]);
	});

	it("answers the same success for any valid email and stores only the code hash", async () => {
		const harness = makeHarness();
		const response = await harness.post("/sign-up/email", {
			email: "Owner@Example.com",
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(harness.sent).toHaveLength(1);
		expect(harness.sent[0]).toMatchObject({ to: "owner@example.com" });
		expect(harness.sent[0]?.text).toContain(code);
		const stored = [...harness.verifications.rows.values()];
		expect(stored).toHaveLength(1);
		expect(stored[0]?.codeHash).not.toContain(code);
	});

	it("refuses a second code request within sixty seconds", async () => {
		const harness = makeHarness();
		await harness.post("/sign-up/email", { email: "owner@example.com" });
		const second = await harness.post("/sign-up/email", {
			email: "owner@example.com",
		});
		expect(second.status).toBe(429);
		expect(await second.json()).toEqual({
			error: { code: "resendTooSoon" },
		});
		expect(harness.sent).toHaveLength(1);
	});

	it("refuses a wrong code and a used code", async () => {
		const harness = makeHarness();
		await harness.post("/sign-up/email", { email: "owner@example.com" });
		const wrong = await harness.post("/sign-up/email/verify", {
			email: "owner@example.com",
			code: "000000",
		});
		expect(wrong.status).toBe(422);
		expect(await wrong.json()).not.toHaveProperty("userEmailVerificationId");
		const right = await harness.post("/sign-up/email/verify", {
			email: "owner@example.com",
			code,
		});
		expect(right.status).toBe(200);
		expect(await right.json()).toEqual({
			ok: true,
			userEmailVerificationId: "verification-1",
		});
		const reused = await harness.post("/sign-up/email/verify", {
			email: "owner@example.com",
			code,
		});
		expect(reused.status).toBe(422);
	});

	it("answers an unknown email at verify with the same refusal shape as a wrong code", async () => {
		const harness = makeHarness();
		const unknown = await harness.post("/sign-up/email/verify", {
			email: "nobody@example.com",
			code,
		});
		expect(unknown.status).toBe(422);
		expect(await unknown.json()).toHaveProperty("error.code");
	});

	it("creates the tenant, starts the contract and signs the owner in", async () => {
		const harness = makeHarness();
		await harness.post("/sign-up/email", { email: "owner@example.com" });
		await harness.post("/sign-up/email/verify", {
			email: "owner@example.com",
			code,
		});
		const response = await harness.post("/sign-up/tenant", signUpBody());
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true, tenantId: "tenant-new" });
		expect(response.headers.get("set-cookie")).toContain(
			"facilitator_session=session-token-value",
		);
		expect(harness.contractStarts).toEqual(["tenant-new"]);
		expect(harness.sessions).toEqual([
			expect.objectContaining({ userId: "user-new", tenantId: "tenant-new" }),
		]);
		expect(harness.tenants.rows.get("tenant-new")).toMatchObject({
			slug: "new-co",
		});
	});

	it("refuses tenant sign-up without a used verification and sets no session cookie", async () => {
		const harness = makeHarness();
		await harness.post("/sign-up/email", { email: "owner@example.com" });
		const response = await harness.post("/sign-up/tenant", signUpBody());
		expect(response.status).toBe(422);
		expect(response.headers.get("set-cookie")).toBeNull();
		expect(harness.sessions).toEqual([]);
		expect(harness.contractStarts).toEqual([]);
		expect(harness.writtenRecords).toEqual([]);
	});

	it("refuses tenant sign-up when the agreement is not the current versions", async () => {
		const harness = makeHarness();
		await harness.post("/sign-up/email", { email: "owner@example.com" });
		await harness.post("/sign-up/email/verify", {
			email: "owner@example.com",
			code,
		});
		const response = await harness.post(
			"/sign-up/tenant",
			signUpBody({ agreedTermsDocumentVersionIds: [] }),
		);
		expect(response.status).toBe(422);
		expect(await response.json()).toEqual({
			error: { code: "termsNotAgreed" },
		});
		expect(harness.contractStarts).toEqual([]);
	});

	it("lists the current terms versions and answers not found when there are none", async () => {
		const harness = makeHarness();
		const listed = await harness.app.request("/terms/current");
		expect(listed.status).toBe(200);
		const body = (await listed.json()) as { versions: { id: string }[] };
		expect(body.versions.map((version) => version.id)).toEqual(
			currentVersions.map((version) => version.id),
		);
		const empty = makeHarness({ versions: [] });
		expect((await empty.app.request("/terms/current")).status).toBe(404);
	});

	it("requires a signed-in user to record terms agreements", async () => {
		const anonymous = makeHarness();
		const refused = await anonymous.post("/terms/agreements", {
			termsDocumentVersionIds: currentVersions.map((version) => version.id),
		});
		expect(refused.status).toBe(401);
		expect(anonymous.userTermsDocumentVersions.rows).toEqual([]);
	});

	it("records the agreements of a signed-in user to the current versions", async () => {
		const harness = makeHarness({ authenticatedUserId: "user-1" });
		const response = await harness.post("/terms/agreements", {
			termsDocumentVersionIds: currentVersions.map((version) => version.id),
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(
			harness.userTermsDocumentVersions.rows.map((row) => row.userId),
		).toEqual(["user-1", "user-1", "user-1"]);
	});
});
