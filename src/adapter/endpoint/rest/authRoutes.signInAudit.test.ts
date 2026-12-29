import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { User } from "../../../domain/entity/User";
import type { TenantAuditEntry } from "./tenantAuditRecorder";
import {
	FixedClock,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserLoginChallengeRepository,
	InMemoryUserRepository,
	InMemoryUserTwoFactorAuthenticationRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import { createAuthRoutes } from "./authRoutes";

const tenant: Tenant = {
	id: "t1",
	slug: "kakuu",
	companyName: "架空商事株式会社",
	mailDomain: null,
	retentionDays: null,
	status: "active",
};
const user: User = {
	id: "u1",
	tenantId: "t1",
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	organizationId: null,
	status: "active",
	passwordHash: "pw:secret",
};

const setup = (
	options: { auditFails?: boolean; sessionToken?: string } = {},
) => {
	const entries: TenantAuditEntry[] = [];
	const common = {
		users: new InMemoryUserRepository([user]),
		sessions: new InMemorySessionRepository(),
		tenants: new InMemoryTenantRepository([tenant]),
		clock: new FixedClock("2026-01-01T00:00:00.000Z"),
		newSessionToken: () => options.sessionToken ?? "session-token",
		hashToken: async (value: string) => `h:${value}`,
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `pw:${value}`,
	};
	const deps = {
		...common,
		loginChallenge: {
			twoFactors: new InMemoryUserTwoFactorAuthenticationRepository([]),
			challenges: new InMemoryUserLoginChallengeRepository(),
			clock: common.clock,
			newLoginChallengeToken: () => "challenge-token",
			hashToken: common.hashToken,
		},
		paidSignUpEnabled: false,
		tenantAudit: async (entry: TenantAuditEntry) => {
			if (options.auditFails) throw new Error("auditLogWriteFailed");
			entries.push(entry);
		},
		googleOAuth: {
			clientId: "client",
			clientSecret: "secret",
			identityRepository: {
				exchangeCode: async () => ({
					email: user.email,
					emailVerified: true,
				}),
			},
		},
	};
	return {
		entries,
		app: new Hono().route("/api", createAuthRoutes(deps as never)),
	};
};

describe("Google sign-in is audited as the signed-in user", () => {
	it("records a sign-in of the user the Google identity matches", async () => {
		const { app, entries } = setup();
		const response = await app.request(
			"/api/auth/google/callback?code=c&state=s",
			{
				headers: {
					cookie: "facilitator_google_state=s; facilitator_google_verifier=v",
				},
				redirect: "manual",
			},
		);
		expect(response.status).toBe(302);
		expect(response.headers.get("set-cookie")).toContain(
			"facilitator_session=session-token",
		);
		expect(entries).toEqual([
			{
				tenantId: "t1",
				userId: "u1",
				action: "signIn",
				targetType: "user",
				targetId: "u1",
				clientIp: null,
			},
		]);
	});
	it("leaves no session behind when the sign-in record cannot be written", async () => {
		const { app } = setup({
			auditFails: true,
			sessionToken: "rolled-back-token",
		});
		const response = await app.request(
			"/api/auth/google/callback?code=c&state=s",
			{
				headers: {
					cookie: "facilitator_google_state=s; facilitator_google_verifier=v",
				},
				redirect: "manual",
			},
		);
		expect(response.status).toBe(500);
		expect(response.headers.get("set-cookie")).toBeNull();
		expect(
			await new InMemorySessionRepository().findByTokenHash(
				"h:rolled-back-token",
			),
		).toBeNull();
	});
});
