import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createAccountSecurityRoutes } from "./accountSecurityRoutes";
import { createAuth } from "./auth";
import type { TenantAuditRecorder } from "./tenantAuditRecorder";
import {
	FixedClock,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserLoginChallengeRepository,
	InMemoryUserPasswordResetRepository,
	InMemoryUserRepository,
	InMemoryUserTwoFactorAuthenticationRepository,
	InMemoryUserTwoFactorDisableAttemptRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import {
	encryptSecret,
	importSecretKey,
} from "../../../domain/usecase/secretCipher";
import {
	base32Encode,
	totpCode,
	totpTimeStep,
} from "../../../domain/usecase/totp";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { User } from "../../../domain/entity/User";

const nowIso = "2026-01-01T00:00:00.000Z";
const secretBytes = new TextEncoder().encode("12345678901234567890");
const base32Secret = base32Encode(secretBytes);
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
	passwordHash: "p:secret",
};

const build = async (
	overrides: {
		sessionCookie?: boolean;
		tenantAudit?: TenantAuditRecorder;
	} = {},
) => {
	const sent: Array<{ to: string; subject: string; text: string }> = [];
	const mailSender: MailSender = {
		send: async (input) => {
			sent.push(input);
		},
	};
	const sessions = new InMemorySessionRepository();
	const twoFactors = new InMemoryUserTwoFactorAuthenticationRepository();
	const challenges = new InMemoryUserLoginChallengeRepository();
	const passwordResets = new InMemoryUserPasswordResetRepository();
	const secretKey = await importSecretKey(new Uint8Array(32).fill(7));
	const common = {
		users: new InMemoryUserRepository([user]),
		sessions,
		tenants: new InMemoryTenantRepository([tenant]),
		clock: new FixedClock(nowIso),
		hashToken: async (value: string) => `h:${value}`,
		hashCode: async (value: string) => `code:${value}`,
		hashPassword: async (value: string) => `p:${value}`,
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `p:${value}`,
	};
	const auth = createAuth({ ...common, sessions } as never);
	const deps = {
		...common,
		newSessionToken: () => "session-token-2",
		passwordResets,
		twoFactors,
		challenges,
		sessionRevocations: sessions,
		twoFactorDisableAttempts:
			new InMemoryUserTwoFactorDisableAttemptRepository(),
		mailSender,
		newResetCode: () => "123456",
		newBackupCode: (() => {
			let index = 0;
			return () => {
				index += 1;
				return `backup${index}`;
			};
		})(),
		newTotpSecret: () => secretBytes,
		newLoginChallengeToken: () => "challenge-token",
		secretKey,
		issuer: "Facilitator MVP",
		requireAuth: auth.requireAuth,
		tenantAudit: overrides.tenantAudit,
	};
	if (overrides.sessionCookie !== false)
		await sessions.save({
			tokenHash: "h:auth-token",
			userId: "u1",
			tenantId: "t1",
			expiresAtIso: "2026-01-02T00:00:00.000Z",
		});
	return {
		app: new Hono().route("/api", createAccountSecurityRoutes(deps as never)),
		sent,
		twoFactors,
		sessions,
		challenges,
		secretKey,
	};
};

const cookie = { cookie: "facilitator_session=auth-token" };
const json = (body: unknown) => ({
	method: "POST",
	headers: { "content-type": "application/json", ...cookie },
	body: JSON.stringify(body),
});
const jsonAnonymous = (body: unknown) => ({
	method: "POST",
	headers: { "content-type": "application/json" },
	body: JSON.stringify(body),
});

describe("password reset routes", () => {
	it("answers the same for a registered and an unregistered email", async () => {
		const { app, sent } = await build();
		const registered = await app.request(
			"/api/password-reset",
			jsonAnonymous({ email: "aoyama.hanako@platform.example" }),
		);
		const unknown = await app.request(
			"/api/password-reset",
			jsonAnonymous({ email: "nobody@example.com" }),
		);
		expect(registered.status).toBe(200);
		expect(unknown.status).toBe(200);
		expect(await registered.json()).toEqual(await unknown.json());
		expect(sent).toHaveLength(1);
	});

	it("rejects a new password shorter than eight characters before checking the code", async () => {
		const { app } = await build();
		const response = await app.request(
			"/api/password-reset/confirm",
			jsonAnonymous({
				email: "aoyama.hanako@platform.example",
				code: "000000",
				newPassword: "short",
			}),
		);
		expect(response.status).toBe(422);
		expect(await response.json()).toEqual({
			error: { code: "passwordTooShort" },
		});
	});

	it("returns invalidCredentials for a wrong code and ok for the right one", async () => {
		const { app } = await build();
		await app.request(
			"/api/password-reset",
			jsonAnonymous({ email: "aoyama.hanako@platform.example" }),
		);
		const wrong = await app.request(
			"/api/password-reset/confirm",
			jsonAnonymous({
				email: "aoyama.hanako@platform.example",
				code: "000000",
				newPassword: "new-password",
			}),
		);
		expect(wrong.status).toBe(401);
		expect(await wrong.json()).toEqual({
			error: { code: "invalidCredentials" },
		});
		const right = await app.request(
			"/api/password-reset/confirm",
			jsonAnonymous({
				email: "aoyama.hanako@platform.example",
				code: "123456",
				newPassword: "new-password",
			}),
		);
		expect(right.status).toBe(200);
		expect(await right.json()).toEqual({ ok: true });
	});
});

describe("two factor routes", () => {
	it("refuses the two factor routes without a session", async () => {
		const { app } = await build({ sessionCookie: false });
		const response = await app.request("/api/me/two-factor");
		expect(response.status).toBe(401);
	});

	it("enrolls with a current code, then disables with both the password and a code", async () => {
		const { app, twoFactors } = await build();
		const status = await app.request("/api/me/two-factor", { headers: cookie });
		expect(await status.json()).toEqual({
			enabled: false,
			backupCodesRemaining: 0,
		});

		const setup = await app.request("/api/me/two-factor/setup", json({}));
		expect(setup.status).toBe(200);
		const { otpAuthUri } = (await setup.json()) as { otpAuthUri: string };
		expect(new URL(otpAuthUri).searchParams.get("secret")).toBe(base32Secret);

		const wrongEnable = await app.request(
			"/api/me/two-factor/enable",
			json({ code: "000000" }),
		);
		expect(wrongEnable.status).toBe(401);

		const code = await totpCode(secretBytes, totpTimeStep(nowIso));
		const enable = await app.request(
			"/api/me/two-factor/enable",
			json({ code }),
		);
		expect(enable.status).toBe(200);
		const { backupCodes } = (await enable.json()) as { backupCodes: string[] };
		expect(backupCodes).toHaveLength(10);
		expect((await twoFactors.findByUserId("u1"))?.enabled).toBe(true);

		const passwordOnly = await app.request(
			"/api/me/two-factor/disable",
			json({ password: "secret", code: "000000" }),
		);
		expect(passwordOnly.status).toBe(401);

		const disable = await app.request(
			"/api/me/two-factor/disable",
			json({ password: "secret", code: backupCodes[0] }),
		);
		expect(disable.status).toBe(200);
		expect(await twoFactors.findByUserId("u1")).toBeNull();
	});

	it("completes a login challenge with a current code and sets the session cookie", async () => {
		const { app, twoFactors, secretKey, challenges } = await build();
		await twoFactors.save({
			userId: "u1",
			encryptedSecret: await encryptSecret(secretKey, base32Secret),
			enabled: true,
			lastUsedTimeStep: null,
			backupCodeHashes: [],
		});
		challenges.rows.set("h:challenge-token", {
			tokenHash: "h:challenge-token",
			userId: "u1",
			tenantId: "t1",
			expiresAtIso: "2026-01-01T00:05:00.000Z",
			failedAttempts: 0,
			usedAtIso: null,
		});
		const code = await totpCode(secretBytes, totpTimeStep(nowIso));
		const response = await app.request(
			"/api/login/two-factor",
			jsonAnonymous({ challengeToken: "challenge-token", code }),
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("set-cookie")).toContain(
			"facilitator_session=session-token-2",
		);
		expect(await response.json()).toEqual({ ok: true });
	});

	it("leaves no session behind when the two factor sign-in record cannot be written", async () => {
		const { app, twoFactors, secretKey, challenges, sessions } = await build({
			tenantAudit: async () => {
				throw new Error("auditLogWriteFailed");
			},
		});
		await twoFactors.save({
			userId: "u1",
			encryptedSecret: await encryptSecret(secretKey, base32Secret),
			enabled: true,
			lastUsedTimeStep: null,
			backupCodeHashes: [],
		});
		challenges.rows.set("h:challenge-token", {
			tokenHash: "h:challenge-token",
			userId: "u1",
			tenantId: "t1",
			expiresAtIso: "2026-01-01T00:05:00.000Z",
			failedAttempts: 0,
			usedAtIso: null,
		});
		const code = await totpCode(secretBytes, totpTimeStep(nowIso));
		const response = await app.request(
			"/api/login/two-factor",
			jsonAnonymous({ challengeToken: "challenge-token", code }),
		);
		expect(response.status).toBe(500);
		expect(response.headers.get("set-cookie")).toBeNull();
		expect(await sessions.findByTokenHash("h:session-token-2")).toBeNull();
	});
});
