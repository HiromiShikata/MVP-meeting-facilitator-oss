import { describe, expect, it } from "vitest";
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
} as Tenant;

const user: User = {
	id: "u1",
	tenantId: "t1",
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	organizationId: null,
	status: "active",
	passwordHash: "pw:secret",
};

const buildApp = (users: User[] = [user]) => {
	const sessions = new InMemorySessionRepository();
	const deps = {
		users: new InMemoryUserRepository(users),
		sessions,
		tenants: new InMemoryTenantRepository([tenant]),
		clock: new FixedClock("2026-01-01T00:00:00.000Z"),
		newSessionToken: () => "session-token",
		hashToken: async (value: string) => `h:${value}`,
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `pw:${value}`,
	};
	const loginChallenge = {
		twoFactors: new InMemoryUserTwoFactorAuthenticationRepository(),
		challenges: new InMemoryUserLoginChallengeRepository(),
		clock: deps.clock,
		newLoginChallengeToken: () => "challenge-token",
		hashToken: deps.hashToken,
	};
	return {
		app: new Hono().route(
			"/api",
			createAuthRoutes({ ...deps, loginChallenge } as never),
		),
		sessions,
	};
};

describe("POST /api/login without a second factor", () => {
	it("returns ok and sets the session cookie as before", async () => {
		const { app } = buildApp();
		const response = await app.request("/api/login", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				email: "aoyama.hanako@platform.example",
				password: "secret",
			}),
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(response.headers.get("set-cookie")).toContain(
			"facilitator_session=session-token",
		);
	});

	it("keeps the invalid credentials response for a wrong password", async () => {
		const { app } = buildApp();
		const response = await app.request("/api/login", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				email: "aoyama.hanako@platform.example",
				password: "wrong",
			}),
		});
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({
			error: { code: "invalidCredentials" },
		});
	});
});
