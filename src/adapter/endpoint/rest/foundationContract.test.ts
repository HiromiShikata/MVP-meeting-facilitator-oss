import { describe, expect, it } from "vitest";
import { createFacilitatorApp } from "./createFacilitatorApp";
import {
	FixedClock,
	InMemoryInvitationRepository,
	InMemoryOrganizationRepository,
	InMemoryUserLoginChallengeRepository,
	InMemoryUserTwoFactorAuthenticationRepository,
	InMemoryRoleRepository,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import type { Permission } from "../../../domain/entity/Permission";

type ContractUser = {
	id: string;
	tenantId: string;
	name: string;
	email: string;
	organizationIds: string[];
	status: "invited" | "active" | "suspended";
	passwordHash?: string;
};
type ContractOrganization = {
	id: string;
	tenantId: string;
	name: string;
	parentId: string | null;
};
type ContractRole = {
	id: string;
	tenantId: string;
	name: string;
	permissions: Permission[];
	fixed: "owner" | "superAdmin" | null;
};
type ContractGrant = {
	roleId: string;
	organizations: { organizationId: string; includeChildren: boolean }[];
};
type ContractTenant = {
	id: string;
	slug: string;
	companyName: string;
	retentionDays: number | null;
	status: "active" | "stopped";
};
type ContractInvitation = {
	tokenHash: string;
	tenantId: string;
	email: string;
	expiresAtIso: string;
	acceptedAtIso: string | null;
};

const password = process.env.TEST_PASSWORD ?? `test-${crypto.randomUUID()}`;
const tenant: ContractTenant = {
	id: "tenant-kakuu",
	slug: "kakuu",
	companyName: "架空商事株式会社",
	retentionDays: null,
	status: "active",
};
const root: ContractOrganization = {
	id: "organization-root",
	tenantId: tenant.id,
	name: "架空商事株式会社",
	parentId: null,
};
const owner: ContractRole = {
	id: "role-owner",
	tenantId: tenant.id,
	name: "Owner",
	fixed: "owner",
	permissions: [],
};
const user: ContractUser = {
	id: "user-aoyama",
	tenantId: tenant.id,
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	organizationIds: [root.id],
	status: "active",
	passwordHash: `password:${password}`,
};
const grant: ContractGrant = {
	roleId: owner.id,
	organizations: [{ organizationId: root.id, includeChildren: true }],
};
function makeApp(
	overrides: {
		users?: ContractUser[];
		tenants?: ContractTenant[];
		roles?: ContractRole[];
		grants?: (ContractGrant & { userId?: string })[];
		organizations?: ContractOrganization[];
		invitations?: ContractInvitation[];
	} = {},
) {
	const users = (overrides.users ?? [user]) as unknown as ConstructorParameters<
		typeof InMemoryUserRepository
	>[0];
	const roles = (overrides.roles ?? [
		owner,
	]) as unknown as ConstructorParameters<typeof InMemoryRoleRepository>[0];
	const organizations = (overrides.organizations ?? [
		root,
	]) as unknown as ConstructorParameters<
		typeof InMemoryOrganizationRepository
	>[0];
	const tenants = (overrides.tenants ?? [
		tenant,
	]) as unknown as ConstructorParameters<typeof InMemoryTenantRepository>[0];
	const grants = (overrides.grants ?? [
		{ ...grant, userId: user.id },
	]) as unknown as ConstructorParameters<
		typeof InMemoryUserRoleGrantRepository
	>[0];
	const invitations = (overrides.invitations ??
		[]) as unknown as ConstructorParameters<
		typeof InMemoryInvitationRepository
	>[0];
	return createFacilitatorApp({
		users: new InMemoryUserRepository(users),
		sessions: new InMemorySessionRepository(),
		invitations: new InMemoryInvitationRepository(invitations),
		organizations: new InMemoryOrganizationRepository(organizations),
		roles: new InMemoryRoleRepository(roles),
		grants: new InMemoryUserRoleGrantRepository(grants),
		tenants: new InMemoryTenantRepository(tenants),
		clock: new FixedClock("2026-12-25T00:00:00.000Z"),
		newSessionToken: () => "session-token",
		newInvitationToken: () => "invitation-token",
		hashToken: async (value: string) => `token:${value}`,
		loginChallenge: {
			twoFactors: new InMemoryUserTwoFactorAuthenticationRepository(),
			challenges: new InMemoryUserLoginChallengeRepository(),
			clock: new FixedClock("2026-12-25T00:00:00.000Z"),
			newLoginChallengeToken: () => "login-challenge-token",
			hashToken: async (value: string) => `token:${value}`,
		},
		hashPassword: async (value: string) => `password:${value}`,
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `password:${value}`,
	});
}

async function json(response: Response) {
	return response.json();
}
async function request(
	app: ReturnType<typeof makeApp>,
	path: string,
	init: RequestInit = {},
) {
	return app.request(path, init);
}
async function login(
	app: ReturnType<typeof makeApp>,
	email = user.email,
	suppliedPassword = password,
) {
	const response = await request(app, "/api/login", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ email, password: suppliedPassword }),
	});
	return {
		response,
		cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
	};
}

describe("foundation contract shapes", () => {
	it("uses organizationIds and nested grant organizations, not legacy fields", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, `/api/users/${user.id}`, {
			headers: { cookie },
		});
		expect(response.status).toBe(200);
		const result = await json(response);
		expect(result.user.organizationIds).toEqual([root.id]);
		expect(result.user.grants).toEqual([
			{
				roleId: owner.id,
				roleName: owner.name,
				organizations: [{ organizationId: root.id, includeChildren: true }],
				includeChildren: true,
				organizationName: root.name,
			},
		]);
		expect(result.user).not.toHaveProperty("organizationId");
		expect(result.user.grants[0]).not.toHaveProperty("viewableOrganizationIds");
	});
	it("does not expose password or session token hashes from admin tenant reads", async () => {
		const superAdmin = {
			id: "role-super-admin",
			tenantId: tenant.id,
			name: "SuperAdmin",
			fixed: "superAdmin" as const,
			permissions: [] as Permission[],
		};
		const app = makeApp({
			roles: [owner, superAdmin],
			grants: [
				{ ...grant, userId: user.id },
				{
					userId: user.id,
					roleId: superAdmin.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			],
		});
		const { cookie } = await login(app);
		const response = await request(app, "/api/admin/tenants/kakuu", {
			headers: { cookie },
		});
		expect(response.status).toBe(200);
		const result = await json(response);
		expect(result.ownerName).toBe(user.name);
		expect(JSON.stringify(result)).not.toContain("passwordHash");
		expect(JSON.stringify(result)).not.toContain("tokenHash");
	});

	it.each([
		["wrong password", user.email, `${password}-wrong`],
		["unknown email", "not-a-real-user@example.invalid", password],
		["stopped tenant", user.email, password],
	])(
		"returns invalidCredentials for %s",
		async (label, email, suppliedPassword) => {
			const app = makeApp({
				tenants:
					label === "stopped tenant"
						? [{ ...tenant, status: "stopped" }]
						: undefined,
			});
			const result = await login(app, email, suppliedPassword);
			expect(result.response.status).toBe(401);
			expect(await json(result.response)).toEqual({
				error: { code: "invalidCredentials" },
			});
		},
	);

	it("does not provide an alice@example.com or plaintext/hash password backdoor", async () => {
		const app = makeApp();
		for (const suppliedPassword of ["password", "hash:password", "secret"]) {
			const response = await request(app, "/api/login", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					email: "alice@example.com",
					password: suppliedPassword,
				}),
			});
			expect(response.status).toBe(401);
			expect(await json(response)).toEqual({
				error: { code: "invalidCredentials" },
			});
		}
	});
});
