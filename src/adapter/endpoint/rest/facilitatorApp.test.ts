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

const tenant = {
	id: "tenant-kakuu",
	slug: "kakuu",
	companyName: "架空商事株式会社",
	retentionDays: null,
	status: "active" as const,
};
const password = process.env.TEST_PASSWORD ?? `test-${crypto.randomUUID()}`;
const root = {
	id: "organization-root",
	tenantId: tenant.id,
	name: "架空商事株式会社",
	parentId: null,
};
const user = {
	id: "user-aoyama",
	tenantId: tenant.id,
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	organizationIds: [root.id],
	status: "active" as const,
	passwordHash: `password:${password}`,
};
const owner = {
	id: "role-owner",
	tenantId: tenant.id,
	name: "Owner",
	fixed: "owner" as const,
	permissions: [],
};
const superAdmin = {
	id: "role-super-admin",
	tenantId: tenant.id,
	name: "SuperAdmin",
	fixed: "superAdmin" as const,
	permissions: [],
};
const secondaryUser = {
	id: "user-secondary",
	tenantId: tenant.id,
	name: "白石美咲",
	email: "shiraishi.misaki@kakuu.example",
	organizationIds: [root.id],
	status: "active" as const,
	passwordHash: `password:${password}`,
};
function makeApp(
	options: {
		users?: object[];
		roles?: object[];
		grants?: object[];
		organizations?: object[];
		tenants?: object[];
		invitations?: object[];
	} = {},
) {
	return createFacilitatorApp({
		users: new InMemoryUserRepository(
			(options.users ?? [user]).map((item) => ({ ...item })) as never,
		),
		sessions: new InMemorySessionRepository(),
		invitations: new InMemoryInvitationRepository(
			(options.invitations ?? []) as never,
		),
		organizations: new InMemoryOrganizationRepository(
			(options.organizations ?? [root]) as never,
		),
		roles: new InMemoryRoleRepository(
			(options.roles ?? [owner, superAdmin]) as never,
		),
		grants: new InMemoryUserRoleGrantRepository(
			(options.grants ?? [
				{
					userId: user.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			]) as never,
		),
		tenants: new InMemoryTenantRepository(
			(options.tenants ?? [tenant]) as never,
		),
		clock: new FixedClock("2026-12-25T00:00:00.000Z"),
		newSessionToken: () => crypto.randomUUID(),
		newInvitationToken: () => crypto.randomUUID(),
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
async function login(app: ReturnType<typeof makeApp>) {
	const response = await app.request("/api/login", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ email: user.email, password }),
	});
	return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}
async function loggedIn() {
	const app = makeApp();
	return { app, cookie: await login(app) };
}
function headers(cookie: string, type = "application/json") {
	return { cookie, "content-type": type };
}
function payload(value: unknown) {
	return JSON.stringify(value);
}

describe("REST foundation acceptance", () => {
	it("returns 401 for every unauthenticated protected route", async () => {
		const app = makeApp();
		const routes = [
			"/api/me",
			"/api/users",
			"/api/organizations",
			"/api/roles",
			"/api/tenant",
			"/api/admin/tenants",
		];
		for (const route of routes)
			expect((await app.request(route)).status).toBe(401);
	});

	it.each([
		[
			"users",
			"/api/users",
			{
				name: "白石美咲",
				email: "shiraishi.misaki@kakuu.example",
				organizationIds: [root.id],
				grants: [],
			},
		],
		[
			"users csv",
			"/api/users/csv",
			"氏名,メール,所属の組織名,ロール名,見られる組織名\n白石美咲,shiraishi.misaki@kakuu.example,架空商事株式会社,,",
		],
		[
			"organizations csv",
			"/api/organizations/csv",
			"組織名,親の組織名\n開発,架空商事株式会社",
		],
		["roles", "/api/roles", { name: "閲覧", permissions: [] }],
		[
			"tenant",
			"/api/tenant",
			{ companyName: "架空商事株式会社", retentionDays: 30 },
		],
		[
			"admin",
			"/api/admin/tenants",
			{
				companyName: "架空商事株式会社",
				slug: "new-tenant",
				ownerName: "白石美咲",
				ownerEmail: "shiraishi.misaki@kakuu.example",
			},
		],
	] as const)(
		"requires permission for %s writes",
		async (_label, route, requestBody) => {
			const app = makeApp({
				roles: [{ ...owner, fixed: null, name: "閲覧" }],
				grants: [{ userId: user.id, roleId: "role-view", organizations: [] }],
			});
			const cookie = await login(app);
			const response = await app.request(route, {
				method: "POST",
				headers: headers(
					cookie,
					typeof requestBody === "string" ? "text/csv" : "application/json",
				),
				body:
					typeof requestBody === "string" ? requestBody : payload(requestBody),
			});
			expect(response.status).toBe(403);
			expect((await json(response)).error.code).toBe("forbidden");
		},
	);

	it.each([
		[
			"users update",
			"PUT",
			"/api/users/user-aoyama",
			{
				name: user.name,
				email: user.email,
				organizationIds: [root.id],
				grants: [],
			},
		],
		[
			"users status",
			"PUT",
			"/api/users/user-aoyama/status",
			{ status: "active" },
		],
		[
			"role update",
			"PUT",
			"/api/roles/role-owner",
			{ name: "Owner", permissions: [] },
		],
		["role delete", "DELETE", "/api/roles/role-owner", null],
		[
			"tenant update",
			"PUT",
			"/api/tenant",
			{ companyName: "架空商事株式会社", retentionDays: 30 },
		],
		[
			"admin tenant update",
			"PUT",
			"/api/admin/tenants/kakuu",
			{ companyName: "架空商事株式会社", ownerUserId: user.id },
		],
		[
			"admin tenant status",
			"PUT",
			"/api/admin/tenants/kakuu/status",
			{ status: "active" },
		],
	] as const)(
		"requires permission for %s",
		async (_label, method, route, requestBody) => {
			const app = makeApp({
				roles: [{ ...owner, fixed: null, name: "閲覧" }],
				grants: [{ userId: user.id, roleId: "role-view", organizations: [] }],
			});
			const cookie = await login(app);
			const response = await app.request(route, {
				method,
				headers: headers(cookie),
				body: requestBody === null ? undefined : payload(requestBody),
			});
			expect(response.status).toBe(403);
			expect((await json(response)).error.code).toBe("forbidden");
		},
	);

	it("returns 404 for another tenant resource and 422 for foreign body ids", async () => {
		const app = makeApp({
			users: [
				user,
				{
					id: "user-other",
					tenantId: "tenant-other",
					name: "白石美咲",
					email: "shiraishi.misaki@kakuu.example",
					organizationIds: [],
					status: "active",
				},
			],
			tenants: [tenant, { ...tenant, id: "tenant-other", slug: "other" }],
		});
		const cookie = await login(app);
		expect(
			(await app.request("/api/users/user-other", { headers: { cookie } }))
				.status,
		).toBe(404);
		const invalid = await app.request("/api/users", {
			method: "POST",
			headers: headers(cookie),
			body: payload({
				name: "白石美咲",
				email: "shiraishi.misaki@kakuu.example",
				organizationIds: ["organization-other"],
				grants: [],
			}),
		});
		expect(invalid.status).toBe(422);
		expect((await json(invalid)).error.code).toBe("invalidReference");
	});

	it("enforces Owner and fixed SuperAdmin grant rules and lastOwner", async () => {
		const { app, cookie } = await loggedIn();
		const superGrant = await app.request("/api/users", {
			method: "POST",
			headers: headers(cookie),
			body: payload({
				name: "白石美咲",
				email: "shiraishi.misaki@kakuu.example",
				organizationIds: [root.id],
				grants: [{ roleId: "role-super-admin", organizations: [] }],
			}),
		});
		expect(superGrant.status).toBe(403);
		const stop = await app.request(`/api/users/${user.id}/status`, {
			method: "PUT",
			headers: headers(cookie),
			body: payload({ status: "suspended" }),
		});
		expect(stop.status).toBe(409);
		expect((await json(stop)).error.code).toBe("lastOwner");
	});

	it("suspending a user invalidates sessions and fixed roles cannot be changed", async () => {
		const app = makeApp({ users: [user, secondaryUser] });
		const ownerCookie = await login(app);
		const secondaryCookie = await app
			.request("/api/login", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: payload({ email: secondaryUser.email, password }),
			})
			.then(
				(response) => response.headers.get("set-cookie")?.split(";")[0] ?? "",
			);
		const status = await app.request(`/api/users/${secondaryUser.id}/status`, {
			method: "PUT",
			headers: headers(ownerCookie),
			body: payload({ status: "suspended" }),
		});
		expect(status.status).toBe(200);
		expect(
			(await app.request("/api/me", { headers: { cookie: secondaryCookie } }))
				.status,
		).toBe(401);
		const fixed = await app.request(`/api/roles/${owner.id}`, {
			method: "PUT",
			headers: headers(ownerCookie),
			body: payload({ name: "Owner", permissions: [] }),
		});
		expect(fixed.status).toBe(403);
	});

	it("deletes a role and removes its grants", async () => {
		const role = {
			id: "role-custom",
			tenantId: tenant.id,
			name: "閲覧",
			fixed: null,
			permissions: [],
		};
		const { app, cookie } = await loggedIn();
		const created = await app.request("/api/roles", {
			method: "POST",
			headers: headers(cookie),
			body: payload({ name: role.name, permissions: [] }),
		});
		expect(created.status).toBe(201);
		const roleId = (await json(created)).role.id as string;
		expect(
			(
				await app.request(`/api/roles/${roleId}`, {
					method: "DELETE",
					headers: { cookie },
				})
			).status,
		).toBe(204);
		expect(
			(await app.request(`/api/roles/${roleId}`, { headers: { cookie } }))
				.status,
		).toBe(404);
	});

	it("returns organization CSV validation rows, preserves ids, and keeps dry-run side effect free", async () => {
		const { app, cookie } = await loggedIn();
		const csv =
			"\ufeff組織名,親の組織名\n架空商事株式会社,\n開発,架空商事株式会社\n,架空商事株式会社\n重複,存在しない組織\n重複,架空商事株式会社";
		const dryRun = await app.request("/api/organizations/csv?dryRun=true", {
			method: "POST",
			headers: headers(cookie, "text/csv"),
			body: csv,
		});
		expect(dryRun.status).toBe(200);
		expect(await json(dryRun)).toEqual(
			expect.objectContaining({
				importedCount: 0,
				validRows: expect.any(Array),
				errors: expect.any(Array),
			}),
		);
		const before = await app.request("/api/organizations", {
			headers: { cookie },
		});
		const imported = await app.request("/api/organizations/csv?dryRun=false", {
			method: "POST",
			headers: headers(cookie, "text/csv"),
			body: "組織名,親の組織名\n架空商事株式会社,\n開発,架空商事株式会社",
		});
		expect(imported.status).toBe(200);
		expect((await json(imported)).importedCount).toBe(1);
		const after = await app.request("/api/organizations", {
			headers: { cookie },
		});
		expect((await json(after)).organizations[0].id).toBe(
			(await json(before)).organizations[0].id,
		);
	});

	it("accepts multiple user CSV lines for one email and returns invitation links", async () => {
		const { app, cookie } = await loggedIn();
		const csv =
			"氏名,メール,所属の組織名,ロール名,見られる組織名\n白石美咲,shiraishi.misaki@kakuu.example,架空商事株式会社,Owner,架空商事株式会社\n白石美咲,shiraishi.misaki@kakuu.example,架空商事株式会社,Owner,架空商事株式会社";
		const response = await app.request("/api/users/csv?dryRun=false", {
			method: "POST",
			headers: headers(cookie, "text/csv"),
			body: csv,
		});
		expect(response.status).toBe(201);
		const result = await json(response);
		expect(result.validRows).toHaveLength(2);
		expect(result.invitations[0].email).toBe("shiraishi.misaki@kakuu.example");
		expect(result.invitations[0].invitationPath).toMatch(
			/^\/invitations\/[^/]+$/,
		);
	});

	it("changes password, drops other sessions, and enforces the minimum", async () => {
		const app = makeApp();
		const first = await login(app);
		const second = await login(app);
		const short = await app.request("/api/me", {
			method: "PUT",
			headers: headers(first),
			body: payload({ name: user.name, email: user.email, password: "short" }),
		});
		expect(short.status).toBe(422);
		const changed = await app.request("/api/me", {
			method: "PUT",
			headers: headers(first),
			body: payload({
				name: user.name,
				email: user.email,
				currentPassword: password,
				password: "long-enough",
			}),
		});
		expect(changed.status).toBe(200);
		expect(
			(await app.request("/api/me", { headers: { cookie: second } })).status,
		).toBe(401);
	});

	it("rejects CSV grant policy violations, reused invitations, and expired invitations", async () => {
		const { app, cookie } = await loggedIn();
		const csv =
			"氏名,メール,所属の組織名,ロール名,見られる組織名\n白石美咲,shiraishi.misaki@kakuu.example,存在しない組織,SuperAdmin,架空商事株式会社\n白石美咲,shiraishi.misaki@kakuu.example,架空商事株式会社,Owner,架空商事株式会社";
		const csvResponse = await app.request("/api/users/csv?dryRun=true", {
			method: "POST",
			headers: headers(cookie, "text/csv"),
			body: csv,
		});
		expect(csvResponse.status).toBe(403);
		const invitation = {
			tokenHash: "token:invitation-token",
			tenantId: tenant.id,
			email: "shiraishi.misaki@kakuu.example",
			roleIds: [owner.id],
			expiresAtIso: "2026-12-26T00:00:00.000Z",
			acceptedAtIso: null,
		};
		const invitationApp = makeApp({
			users: [user, { ...secondaryUser, passwordHash: null }],
			invitations: [invitation],
		});
		const accepted = await invitationApp.request("/api/invitations/accept", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: payload({
				invitationToken: "invitation-token",
				password: "long-enough",
			}),
		});
		expect(accepted.status).toBe(201);
		const reused = await invitationApp.request("/api/invitations/accept", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: payload({
				invitationToken: "invitation-token",
				password: "long-enough",
			}),
		});
		expect(reused.status).toBe(409);
		const expired = makeApp({
			users: [user, secondaryUser],
			invitations: [
				{
					...invitation,
					tokenHash: "token:expired",
					expiresAtIso: "2026-12-24T00:00:00.000Z",
				},
			],
		});
		const expiredResponse = await expired.request("/api/invitations/accept", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: payload({ invitationToken: "expired", password: "long-enough" }),
		});
		expect(expiredResponse.status).toBe(404);
	});
});
