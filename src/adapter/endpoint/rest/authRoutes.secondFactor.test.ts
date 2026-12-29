import { beforeEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createAuthRoutes } from "./authRoutes";
import {
	FixedClock,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserLoginChallengeRepository,
	InMemoryUserRepository,
	InMemoryUserTwoFactorAuthenticationRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { User } from "../../../domain/entity/User";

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

const build = (options: {
	withSecondFactor: boolean;
	googleIdentity?: { email: string; emailVerified: boolean };
}) => {
	const sessions = new InMemorySessionRepository();
	const twoFactors = new InMemoryUserTwoFactorAuthenticationRepository(
		options.withSecondFactor
			? [
					{
						userId: "u1",
						encryptedSecret: "unused",
						enabled: true,
						lastUsedTimeStep: null,
						backupCodeHashes: [],
					},
				]
			: [],
	);
	const challenges = new InMemoryUserLoginChallengeRepository();
	const common = {
		users: new InMemoryUserRepository([user]),
		sessions,
		tenants: new InMemoryTenantRepository([tenant]),
		clock: new FixedClock("2026-01-01T00:00:00.000Z"),
		newSessionToken: () => "session-token",
		hashToken: async (value: string) => `h:${value}`,
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `pw:${value}`,
	};
	const deps = {
		...common,
		loginChallenge: {
			twoFactors,
			challenges,
			clock: common.clock,
			newLoginChallengeToken: () => "challenge-token",
			hashToken: common.hashToken,
		},
		googleOAuth: options.googleIdentity
			? {
					clientId: "client",
					clientSecret: "secret",
					identityRepository: {
						exchangeCode: async () => options.googleIdentity,
					},
				}
			: undefined,
	};
	return {
		sessions,
		challenges,
		app: new Hono().route("/api", createAuthRoutes(deps as never)),
	};
};

beforeEach(() => {
	new InMemorySessionRepository().rows.clear();
});

describe("POST /api/login with a second factor", () => {
	it("returns a challenge and sets no session cookie", async () => {
		const { app, sessions } = build({ withSecondFactor: true });
		const response = await app.request("/api/login", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				email: "aoyama.hanako@platform.example",
				password: "secret",
			}),
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			ok: true,
			twoFactorRequired: true,
			challengeToken: "challenge-token",
		});
		expect(response.headers.get("set-cookie")).toBeNull();
		expect(sessions.rows.size).toBe(0);
	});
});

describe("GET /api/auth/google/callback with a second factor", () => {
	it("redirects to the login page with a challenge cookie and no session", async () => {
		const { app, sessions } = build({
			withSecondFactor: true,
			googleIdentity: {
				email: "aoyama.hanako@platform.example",
				emailVerified: true,
			},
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
		expect(response.status).toBe(302);
		expect(response.headers.get("location")).toContain("/login?twoFactor=1");
		const cookies = response.headers.get("set-cookie") ?? "";
		expect(cookies).toContain("facilitator_login_challenge=challenge-token");
		expect(cookies).not.toContain("facilitator_session=");
		expect(sessions.rows.size).toBe(0);
	});
});
