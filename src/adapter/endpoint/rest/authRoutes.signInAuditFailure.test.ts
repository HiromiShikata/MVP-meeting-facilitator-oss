import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { User } from "../../../domain/entity/User";
import {
	FixedClock,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserLoginChallengeRepository,
	InMemoryUserRepository,
	InMemoryUserTwoFactorAuthenticationRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import { InMemoryOperatorErrorStateRepository } from "../../../domain/usecase/testDoubles";
import { createAuthRoutes } from "./authRoutes";
import { createOperatorErrorHandler } from "./operatorErrorHandler";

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

const auditError = new RangeError("auditLogWriteFailed");

const setup = () => {
	const sessions = new InMemorySessionRepository();
	const clock = new FixedClock("2026-01-01T00:00:00.000Z");
	const hashToken = async (value: string) => `h:${value}`;
	const deps = {
		users: new InMemoryUserRepository([user]),
		sessions,
		tenants: new InMemoryTenantRepository([tenant]),
		clock,
		newSessionToken: () => "session-token",
		hashToken,
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `pw:${value}`,
		loginChallenge: {
			twoFactors: new InMemoryUserTwoFactorAuthenticationRepository([]),
			challenges: new InMemoryUserLoginChallengeRepository(),
			clock,
			newLoginChallengeToken: () => "challenge-token",
			hashToken,
		},
		paidSignUpEnabled: false,
		tenantAudit: async () => {
			throw auditError;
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
		sessions,
		app: new Hono().route("/api", createAuthRoutes(deps as never)),
	};
};

const signIns = [
	{
		method: "password",
		path: "/api/login",
		init: {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ email: user.email, password: "secret" }),
		},
	},
	{
		method: "Google",
		path: "/api/auth/google/callback?code=c&state=s",
		init: {
			headers: {
				cookie: "facilitator_google_state=s; facilitator_google_verifier=v",
			},
		},
	},
];

describe("a sign-in whose audit record cannot be written", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it.each(signIns)(
		"fails the $method sign-in with auditRecordFailed and leaves no session",
		async ({ path, init }) => {
			const errorSpy = vi
				.spyOn(console, "error")
				.mockImplementation(() => undefined);
			const { app, sessions } = setup();
			const response = await app.request(path, init);
			expect(response.status).toBe(500);
			expect(response.headers.get("set-cookie")).toBeNull();
			expect(await sessions.findByTokenHash("h:session-token")).toBeNull();
			expect(await response.text()).toBe(
				JSON.stringify({ error: { code: "auditRecordFailed" } }),
			);
			expect(errorSpy).toHaveBeenCalledWith(
				"sign-in audit record failed",
				auditError,
			);
		},
	);

	it("keeps the code and notifies the operator of the original error", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const sent: Array<{ to: string; subject: string; text: string }> = [];
		const { app } = setup();
		app.onError(
			createOperatorErrorHandler({
				operator: {
					mailSender: { send: async (input) => void sent.push(input) },
					operatorEmail: "ops@example.com",
					states: new InMemoryOperatorErrorStateRepository(),
				},
				clock: new FixedClock("2026-01-01T00:00:00.000Z"),
			}),
		);
		const response = await app.request("/api/login", signIns[0]?.init);
		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({
			error: { code: "auditRecordFailed" },
		});
		expect(sent).toHaveLength(1);
		expect(sent[0]?.text).toContain("RangeError");
	});
});
