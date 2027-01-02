import { describe, expect, it } from "vitest";
import type { TenantAuditLog } from "../../../domain/entity/TenantAuditLog";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import { InMemoryTenantAuditLogRepository } from "../../../domain/usecase/testDoubles";
import type { FacilitatorExtraDeps } from "./featureDeps";
import {
	auth,
	makeApp,
	inMemoryAuditDeps,
	json,
	login,
	otherTenant,
	request,
	root,
	tenant,
	development,
	aoyama,
	shiraishi,
	type ContractUser,
} from "./testApp";

const auditorRole = {
	id: "role-auditor",
	tenantId: tenant.id,
	name: "Auditor",
	fixed: null,
	permissions: ["viewAuditLog"] as const,
};

const auditor: ContractUser = {
	...aoyama,
	id: "user-auditor",
	name: "Auditor",
	email: "auditor@example.com",
	organizationIds: [root.id],
};

const actor: ContractUser = {
	...shiraishi,
	id: "user-actor",
	name: "Actor Name",
	email: "actor@example.com",
	organizationIds: [development.id],
};

const otherTenantUser: ContractUser = {
	...aoyama,
	id: "user-other-tenant",
	tenantId: otherTenant.id,
	name: "Other Tenant Name",
	email: "other-tenant@example.com",
	organizationIds: [],
};

const auditLog = (
	id: string,
	userId: string,
	tenantId: string = tenant.id,
): TenantAuditLog => ({
	id,
	tenantId,
	userId,
	action: "userUpdate",
	targetType: "user",
	targetId: null,
	occurredAtIso: "2026-12-01T00:00:00.000Z",
	clientIp: null,
});

const extraWith = (
	paidSignUpEnabled: boolean,
	auditLogs: InMemoryTenantAuditLogRepository,
): FacilitatorExtraDeps =>
	({
		identity: {},
		accountSecurity: {},
		audit: { ...inMemoryAuditDeps(), auditLogs },
		operatorErrors: {},
		paidSignUp: paidSignUpEnabled ? { signUp: {}, billing: {} } : null,
		contracts: new InMemoryTenantContractRepository([]),
		usages: {},
		plans: [],
	}) as never;

function auditApp(
	paidSignUpEnabled: boolean,
	auditLogs = new InMemoryTenantAuditLogRepository(),
) {
	const app = makeApp(
		{
			users: [auditor, actor, otherTenantUser],
			roles: [auditorRole],
			organizations: [root, development],
			grants: [
				{
					userId: auditor.id,
					roleId: auditorRole.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			],
		},
		{ extra: extraWith(paidSignUpEnabled, auditLogs) },
	);
	return { app, auditLogs };
}

describe("audit log actor names through the API", () => {
	it("returns the acting user's name to a viewer who cannot list users (A1)", async () => {
		const { app, auditLogs } = auditApp(true);
		await auditLogs.append(auditLog("log-actor", actor.id));
		const { cookie } = await login(app, auditor.email);

		const users = await request(app, "/api/users", auth(cookie));
		expect(users.status).toBe(403);

		const page = await json(
			await request(app, "/api/tenant/audit-logs", auth(cookie)),
		);
		const item = page.items.find(
			(entry: { id: string }) => entry.id === "log-actor",
		);
		expect(item.userName).toBe("Actor Name");
	});

	it("returns a null name for an acting user whose row no longer exists (A2)", async () => {
		const { app, auditLogs } = auditApp(true);
		await auditLogs.append(auditLog("log-deleted", "user-deleted"));
		const { cookie } = await login(app, auditor.email);

		const page = await json(
			await request(app, "/api/tenant/audit-logs", auth(cookie)),
		);
		const item = page.items.find(
			(entry: { id: string }) => entry.id === "log-deleted",
		);
		expect(item.userName).toBeNull();
	});

	it("never takes the name of a user from another tenant (A3)", async () => {
		const { app, auditLogs } = auditApp(true);
		await auditLogs.append(auditLog("log-cross-tenant", otherTenantUser.id));
		const { cookie } = await login(app, auditor.email);

		const page = await json(
			await request(app, "/api/tenant/audit-logs", auth(cookie)),
		);
		const item = page.items.find(
			(entry: { id: string }) => entry.id === "log-cross-tenant",
		);
		expect(item.userName).toBeNull();
	});
});

describe("audit log route availability by paid sign-up flag (F1)", () => {
	it.each([
		[false, 404],
		[true, 200],
	])(
		"audit log endpoint answers with status %s when paid sign-up flag is %s",
		async (paidSignUpEnabled, expectedStatus) => {
			const { app } = auditApp(paidSignUpEnabled);
			const { cookie } = await login(app, auditor.email);
			const response = await request(
				app,
				"/api/tenant/audit-logs",
				auth(cookie),
			);
			expect(response.status).toBe(expectedStatus);
		},
	);
});
