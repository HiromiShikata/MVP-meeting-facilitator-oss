import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { TenantAuditLog } from "../../../domain/entity/TenantAuditLog";
import type { TenantAuditLogRepository } from "../../../domain/usecase/adapter-interface/repository/TenantAuditLogRepository";
import {
	InMemorySessionRepository,
	InMemoryUserLoginChallengeRepository,
	InMemoryUserPasswordResetRepository,
	InMemoryUserTwoFactorAuthenticationRepository,
	InMemoryUserTwoFactorDisableAttemptRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import { createTenantAuditRoutes } from "./tenantAuditRoutes";
import {
	FixedClock,
	InMemoryObjectStorage,
	InMemoryTenantAuditLogRepository,
	InMemoryTenantData,
	InMemoryTenantDataExportRepository,
} from "../../../domain/usecase/testDoubles";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import { tenantAuditActionFor } from "./tenantAuditMiddleware";
import { createTenantAuditRecorder } from "./tenantAuditRecorder";
import {
	auth,
	json,
	login,
	makeApp,
	password,
	request,
	aoyama,
	tenant,
} from "./testApp";

const nowIso = "2026-12-28T00:00:00.000Z";

const extraWithAudit = (
	auditLogs: TenantAuditLogRepository,
): FacilitatorExtraDeps => {
	let counter = 0;
	return {
		identity: {},
		audit: {
			auditLogs,
			dataExports: new InMemoryTenantDataExportRepository(),
			tenantData: new InMemoryTenantData({
				tenants: [{ id: tenant.id }],
				users: [],
			}),
			objectStorage: new InMemoryObjectStorage(),
			newId: () => `audit-${++counter}`,
		},
		accountSecurity: {
			sessionRevocations: new InMemorySessionRepository(),
			passwordResets: new InMemoryUserPasswordResetRepository(),
			twoFactors: new InMemoryUserTwoFactorAuthenticationRepository(),
			challenges: new InMemoryUserLoginChallengeRepository(),
			mailSender: { send: async () => {} },
			secretKey: undefined,
			issuer: "Facilitator",
			verifyPassword: async (value: string, hashed: string) =>
				hashed === `password:${value}`,
			hashPassword: async (value: string) => `password:${value}`,
			newResetCode: () => "123456",
			newBackupCode: () => "backup-1",
			newTotpSecret: () => new Uint8Array(20),
			twoFactorDisableAttempts:
				new InMemoryUserTwoFactorDisableAttemptRepository(),
		},
		hashCode: async (value: string) => `code:${value}`,
		operatorErrors: {},
		paidSignUp: { signUp: {}, billing: {} },
		contracts: new InMemoryTenantContractRepository([]),
		usages: new InMemoryTenantUsageRepository(),
		plans: [],
		clock: new FixedClock(nowIso),
	} as never;
};

const rowsOf = (auditLogs: InMemoryTenantAuditLogRepository) =>
	auditLogs.logs.map((log: TenantAuditLog) => ({
		action: log.action,
		targetType: log.targetType,
		targetId: log.targetId,
		userId: log.userId,
		tenantId: log.tenantId,
	}));

describe("tenant audit log records every traced action", () => {
	it.each([
		{
			label: "sign-in of a known user",
			run: async (app: ReturnType<typeof makeApp>) => {
				await login(app);
			},
			expected: {
				action: "signIn",
				targetType: "user",
				targetId: aoyama.id,
				userId: aoyama.id,
			},
		},
		{
			label: "failed sign-in of a known user",
			run: async (app: ReturnType<typeof makeApp>) => {
				await login(app, aoyama.email, "wrong-password-value");
			},
			expected: {
				action: "signInFailed",
				targetType: "user",
				targetId: aoyama.id,
				userId: aoyama.id,
			},
		},
		{
			label: "sign-out",
			run: async (app: ReturnType<typeof makeApp>) => {
				const { cookie } = await login(app);
				await request(app, "/api/logout", {
					method: "POST",
					headers: { cookie },
				});
			},
			expected: {
				action: "logout",
				targetType: "session",
				targetId: null,
				userId: aoyama.id,
			},
		},
		{
			label: "password change",
			run: async (app: ReturnType<typeof makeApp>) => {
				const { cookie } = await login(app);
				await request(app, "/api/me", {
					method: "PUT",
					...auth(cookie),
					body: JSON.stringify({
						password: "new-password-value",
						currentPassword: password,
					}),
				});
			},
			expected: {
				action: "passwordChange",
				targetType: "user",
				targetId: aoyama.id,
				userId: aoyama.id,
			},
		},
	])("records $label", async ({ run, expected }) => {
		const auditLogs = new InMemoryTenantAuditLogRepository();
		const app = makeApp({}, { extra: extraWithAudit(auditLogs) });
		await run(app);
		expect(rowsOf(auditLogs)).toContainEqual({
			...expected,
			tenantId: tenant.id,
		});
	});

	it("answers 500 for a mapped action when no audit log repository is wired instead of skipping the record", async () => {
		const extra = extraWithAudit(new InMemoryTenantAuditLogRepository());
		extra.audit = { ...extra.audit, auditLogs: undefined as never };
		const app = makeApp({}, { extra });
		const { response } = await login(app);
		expect(response.status).toBe(500);
	});

	it("leaves no session behind when the sign-in record cannot be written", async () => {
		const auditLogs = new InMemoryTenantAuditLogRepository();
		auditLogs.append = async () => {
			throw new Error("auditLogWriteFailed");
		};
		const sessions = new InMemorySessionRepository().rows;
		const sessionCountBefore = sessions.size;
		const app = makeApp({}, { extra: extraWithAudit(auditLogs) });
		const { response } = await login(app);
		expect(response.status).toBe(500);
		expect(sessions.size).toBe(sessionCountBefore);
	});

	it("notifies the operator with the audit recording error details", async () => {
		const auditLogs = new InMemoryTenantAuditLogRepository();
		const errorMessage = "audit insert failed for test";
		auditLogs.append = async () => {
			throw new Error(errorMessage);
		};
		const notificationMessages: string[] = [];
		const recorder = createTenantAuditRecorder({
			auditLogs,
			clock: new FixedClock(nowIso),
			newId: () => "audit-1",
			operatorErrorNotifier: async (error: unknown) => {
				if (error instanceof Error)
					notificationMessages.push(`${error.name}: ${error.message}`);
			},
		} as never);

		await expect(
			recorder({
				tenantId: tenant.id,
				userId: aoyama.id,
				action: "signIn",
				targetType: "user",
				targetId: aoyama.id,
				clientIp: null,
			}),
		).rejects.toThrow(errorMessage);
		expect(notificationMessages[0]).toContain(errorMessage);
		expect(notificationMessages[0]).toContain("Error");
	});

	it("shows the recorded sign-in on the audit log screen for the tenant and period", async () => {
		const auditLogs = new InMemoryTenantAuditLogRepository();
		const app = makeApp({}, { extra: extraWithAudit(auditLogs) });
		const { cookie } = await login(app);
		const response = await request(
			app,
			`/api/tenant/audit-logs?from=${encodeURIComponent("2026-12-21T00:00:00.000Z")}&to=${encodeURIComponent("2026-12-29T00:00:00.000Z")}`,
			{ headers: { cookie } },
		);
		expect(response.status).toBe(200);
		const body = await json(response);
		expect(body.items.map((item: { action: string }) => item.action)).toContain(
			"signIn",
		);
	});

	it("does not answer success when the audit log cannot be written", async () => {
		const stored = new InMemoryTenantAuditLogRepository();
		const failing: TenantAuditLogRepository = {
			append: async (log) => {
				if (log.action === "logout") throw new Error("d1Unavailable");
				await stored.append(log);
			},
			list: async (query) => stored.list(query),
		};
		const app = makeApp({}, { extra: extraWithAudit(failing) });
		const { cookie } = await login(app);
		const response = await request(app, "/api/logout", {
			method: "POST",
			headers: { cookie },
		});
		expect(response.status).toBe(500);
	});
});

describe("password reset and export download are audited", () => {
	it("records the password reset of the user who confirmed it", async () => {
		const auditLogs = new InMemoryTenantAuditLogRepository();
		const app = makeApp({}, { extra: extraWithAudit(auditLogs) });
		await request(app, "/api/password-reset", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ email: aoyama.email }),
		});
		const confirmed = await request(app, "/api/password-reset/confirm", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				email: aoyama.email,
				code: "123456",
				newPassword: "reset-password-value",
			}),
		});
		expect(confirmed.status).toBe(200);
		expect(rowsOf(auditLogs)).toContainEqual({
			action: "passwordReset",
			targetType: "user",
			targetId: aoyama.id,
			userId: aoyama.id,
			tenantId: tenant.id,
		});
	});

	it("records each download of an export and not its creation", async () => {
		let counter = 0;
		const auditLogs = new InMemoryTenantAuditLogRepository();
		const app = new Hono().route(
			"/api",
			createTenantAuditRoutes({
				auditLogs,
				dataExports: new InMemoryTenantDataExportRepository(),
				tenantData: new InMemoryTenantData({
					tenants: [{ id: tenant.id }],
					users: [],
				}),
				objectStorage: new InMemoryObjectStorage(),
				clock: new FixedClock(nowIso),
				newId: () => `id-${++counter}`,
				authorize: async () => ({
					status: "ok" as const,
					userId: aoyama.id,
					tenantId: tenant.id,
				}),
			}),
		);
		await app.request("/api/tenant/data-exports", { method: "POST" });
		const download = await app.request(
			"/api/tenant/data-exports/id-1/download",
		);
		expect(download.status).toBe(200);
		expect(
			auditLogs.logs.map((log) => ({
				action: log.action,
				targetId: log.targetId,
				userId: log.userId,
			})),
		).toEqual([
			{ action: "dataExportDownload", targetId: "id-1", userId: aoyama.id },
		]);
	});
});

describe("route to audit action mapping for the paid service", () => {
	it.each([
		{
			method: "POST",
			routePath: "/api/me/two-factor/enable",
			action: "twoFactorEnable",
			targetType: "user",
		},
		{
			method: "POST",
			routePath: "/api/me/two-factor/disable",
			action: "twoFactorDisable",
			targetType: "user",
		},
		{
			method: "PUT",
			routePath: "/api/tenant/identity-provider",
			action: "identityProviderUpdate",
			targetType: "identityProvider",
		},
		{
			method: "DELETE",
			routePath: "/api/tenant/identity-provider",
			action: "identityProviderDelete",
			targetType: "identityProvider",
		},
	])(
		"maps $method $routePath to $action",
		({ method, routePath, action, targetType }) => {
			expect(tenantAuditActionFor(method, routePath)).toEqual({
				action,
				targetType,
			});
		},
	);
});
