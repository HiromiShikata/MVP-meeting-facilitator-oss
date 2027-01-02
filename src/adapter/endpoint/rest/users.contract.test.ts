import { describe, expect, it } from "vitest";
import {
	auth,
	authenticatedBody,
	development,
	shiraishi,
	json,
	login,
	makeApp,
	request,
	root,
	aoyama,
	tenant,
	otherTenant,
	owner,
	superAdmin,
} from "./testApp";

describe("users REST contract", () => {
	it.each([
		["GET", "/api/users"],
		["POST", "/api/users"],
		["PUT", "/api/users/user-shiraishi"],
		["PUT status", "/api/users/user-shiraishi/status"],
		["POST csv", "/api/users/csv"],
	])("denies a user without permissions for %s", async (_label, path) => {
		const app = makeApp({
			users: [aoyama, shiraishi],
			roles: [owner],
			grants: [],
		});
		const { cookie } = await login(app);
		const method =
			path === "/api/users"
				? "POST"
				: path.endsWith("csv")
					? "POST"
					: path.includes("/status") || path.includes("user-shiraishi")
						? "PUT"
						: "GET";
		const init =
			method === "GET"
				? auth(cookie)
				: { method, ...authenticatedBody(cookie, {}) };
		const response = await request(app, path, init);
		expect(response.status).toBe(403);
		expect((await json(response)).error.code).toBe("forbidden");
	});
	it.each([
		["GET", ""],
		["PUT", ""],
		["status", "/status"],
	])(
		"returns notFound for another tenant user on %s",
		async (_label, suffix) => {
			const app = makeApp({
				tenants: [tenant, otherTenant],
				users: [aoyama, { ...shiraishi, tenantId: otherTenant.id }],
				roles: [owner],
				grants: [
					{
						userId: aoyama.id,
						roleId: owner.id,
						organizations: [{ organizationId: root.id, includeChildren: true }],
					},
				],
			});
			const { cookie } = await login(app);
			const response = await request(
				app,
				`/api/users/${shiraishi.id}${suffix}`,
				suffix
					? { method: "PUT", ...authenticatedBody(cookie, {}) }
					: auth(cookie),
			);
			expect(response.status).toBe(404);
			expect((await json(response)).error.code).toBe("notFound");
		},
	);
	it("rejects foreign role and organization references", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		for (const payload of [
			{ organizationIds: ["foreign-organization"], grants: [] },
			{
				organizationIds: [root.id],
				grants: [{ roleId: "foreign-role", organizations: [] }],
			},
		]) {
			const response = await request(app, "/api/users", {
				method: "POST",
				...authenticatedBody(cookie, {
					name: shiraishi.name,
					email: shiraishi.email,
					...payload,
				}),
			});
			expect(response.status).toBe(422);
			expect((await json(response)).error.code).toBe("invalidReference");
		}
	});
	it("returns an invitationPath", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/users", {
			method: "POST",
			...authenticatedBody(cookie, {
				name: shiraishi.name,
				email: shiraishi.email,
				organizationIds: [development.id],
				grants: [],
			}),
		});
		expect(response.status).toBe(201);
		expect((await json(response)).invitationPath).toMatch(/^\/invitations\/\w/);
	});
	it("rejects duplicate email", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/users", {
			method: "POST",
			...authenticatedBody(cookie, {
				name: "別名",
				email: aoyama.email,
				organizationIds: [root.id],
				grants: [],
			}),
		});
		expect(response.status).toBe(409);
		expect((await json(response)).error.code).toBe("emailTaken");
	});
	it("requires management permission to read user details, grants, roles, and organization CSV", async () => {
		const app = makeApp({
			users: [aoyama, shiraishi],
			roles: [owner],
			grants: [],
		});
		const { cookie } = await login(app);
		for (const [path, init] of [
			["/api/users", auth(cookie)],
			["/api/users/user-shiraishi", auth(cookie)],
			["/api/roles", auth(cookie)],
			["/api/roles/role-owner", auth(cookie)],
			[
				"/api/organizations/csv?dryRun=false",
				{ method: "POST", ...auth(cookie), body: "組織名,親の組織名\n開発," },
			],
		] as const) {
			const response = await request(app, path, init);
			expect(response.status).toBe(403);
		}
	});
	it("does not apply a management permission outside the organization on its grant", async () => {
		const managerRole = {
			id: "role-manager",
			tenantId: tenant.id,
			name: "Manager",
			fixed: null,
			permissions: ["inviteAndManageUsers"] as const,
		};
		const manager = {
			...shiraishi,
			id: "user-manager",
			email: "manager@kakuu.example",
			organizationIds: [root.id],
		};
		const app = makeApp({
			users: [manager, shiraishi],
			roles: [managerRole],
			grants: [
				{
					userId: manager.id,
					roleId: managerRole.id,
					organizations: [{ organizationId: root.id, includeChildren: false }],
				},
			],
		});
		const { cookie } = await login(app, manager.email);
		const response = await request(
			app,
			"/api/users?organizationId=organization-development",
			auth(cookie),
		);
		expect(response.status).toBe(200);
		expect((await json(response)).users).toEqual([]);
	});
	it("supports query filters and total and roleNames", async () => {
		const app = makeApp({ users: [aoyama, shiraishi] });
		const { cookie } = await login(app);
		const response = await request(
			app,
			"/api/users?q=白石&organizationId=organization-development&limit=1&offset=0",
			auth(cookie),
		);
		expect(response.status).toBe(200);
		const result = await json(response);
		expect(result).toMatchObject({ total: 1 });
		expect(result.users[0]).toMatchObject({
			email: shiraishi.email,
			roleNames: expect.any(Array),
			organizations: [{ id: development.id, name: development.name }],
		});
	});
	it("returns user detail organizations and named grant visibility", async () => {
		const app = makeApp({
			roles: [owner, superAdmin],
			grants: [
				{ userId: aoyama.id, roleId: superAdmin.id, organizations: [] },
				{
					userId: aoyama.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			],
		});
		const { cookie } = await login(app);
		const result = await json(
			await request(app, `/api/users/${aoyama.id}`, auth(cookie)),
		);
		expect(result.user).toMatchObject({
			name: aoyama.name,
			organizations: [{ id: root.id, name: "架空商事株式会社" }],
			grants: expect.arrayContaining([
				expect.objectContaining({
					roleName: "SuperAdmin",
					organizationName: "全テナント",
					includeChildren: false,
				}),
				expect.objectContaining({
					roleName: "Owner",
					organizationName: "架空商事株式会社",
					includeChildren: true,
				}),
			]),
		});
	});
	it.each(["PUT", "POST", "CSV"])(
		"allows an Owner to grant Owner through %s",
		async (method) => {
			const app = makeApp();
			const { cookie } = await login(app);
			const path =
				method === "PUT"
					? `/api/users/${aoyama.id}`
					: method === "POST"
						? "/api/users"
						: "/api/users/csv";
			const response = await request(app, path, {
				method: method === "CSV" ? "POST" : method,
				...authenticatedBody(cookie, {
					name: shiraishi.name,
					email: shiraishi.email,
					roleIds: ["role-owner"],
					grants: [{ roleId: "role-owner", organizations: [] }],
				}),
			});
			expect(response.status).toBe(
				method === "PUT" ? 403 : method === "POST" ? 201 : 200,
			);
		},
	);
	it.each(["PUT", "POST", "CSV"])(
		"never grants SuperAdmin through %s",
		async (method) => {
			const app = makeApp();
			const { cookie } = await login(app);
			const response = await request(
				app,
				method === "PUT"
					? `/api/users/${aoyama.id}`
					: method === "POST"
						? "/api/users"
						: "/api/users/csv",
				{
					method: method === "CSV" ? "POST" : method,
					...authenticatedBody(cookie, {
						name: shiraishi.name,
						email: shiraishi.email,
						grants: [{ roleId: "role-super-admin", organizations: [] }],
					}),
				},
			);
			expect(response.status).toBe(403);
			expect((await json(response)).error.code).toBe("forbidden");
		},
	);
	it("does not let a manager grant outside the organizations carried by its permission grant", async () => {
		const manager = {
			...shiraishi,
			id: "user-manager",
			email: "manager@kakuu.example",
			organizationIds: [root.id],
		};
		const managerRole = {
			id: "role-manager",
			tenantId: tenant.id,
			name: "Manager",
			fixed: null,
			permissions: ["inviteAndManageUsers"] as const,
		};
		const app = makeApp({
			users: [manager],
			roles: [owner, managerRole],
			grants: [
				{
					userId: manager.id,
					roleId: managerRole.id,
					organizations: [{ organizationId: root.id, includeChildren: false }],
				},
			],
		});
		const { cookie } = await login(app, manager.email);
		const response = await request(app, "/api/users", {
			method: "POST",
			...authenticatedBody(cookie, {
				name: "新規",
				email: "new@example.com",
				organizationIds: [development.id],
				grants: [
					{
						roleId: owner.id,
						organizations: [
							{ organizationId: development.id, includeChildren: false },
						],
					},
				],
			}),
		});
		expect(response.status).toBe(403);
	});
	it("does not let a user grant a role to themself", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/users/user-aoyama/grants", {
			method: "PUT",
			...authenticatedBody(cookie, {
				grants: [{ roleId: owner.id, organizations: [] }],
			}),
		});
		expect(response.status).toBe(403);
	});
	it("rejects suspending or de-granting the last Owner", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const status = await request(app, `/api/users/${aoyama.id}/status`, {
			method: "PUT",
			...authenticatedBody(cookie, { status: "suspended" }),
		});
		expect(status.status).toBe(409);
		expect((await json(status)).error.code).toBe("lastOwner");
		const grants = await request(app, `/api/users/${aoyama.id}/grants`, {
			method: "PUT",
			...authenticatedBody(cookie, { grants: [] }),
		});
		expect(grants.status).toBe(409);
		expect((await json(grants)).error.code).toBe("lastOwner");
	});
	it("refuses fixed-role grants from a manager on every grant path", async () => {
		const manager = {
			id: "user-manager",
			...shiraishi,
			organizationIds: [root.id],
		};
		const managerRole = {
			id: "role-manager",
			tenantId: tenant.id,
			name: "Manager",
			fixed: null,
			permissions: ["inviteAndManageUsers", "manageRoles"] as const,
		};
		const app = makeApp({
			users: [manager],
			roles: [owner, managerRole],
			grants: [
				{
					userId: manager.id,
					roleId: managerRole.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			],
		});
		const { cookie } = await login(app, manager.email);
		for (const [path, body] of [
			[
				`/api/users/${manager.id}/grants`,
				{ grants: [{ roleId: owner.id, organizations: [] }] },
			],
			[
				"/api/users",
				{
					name: "新規",
					email: "new@example.com",
					organizationIds: [],
					grants: [{ roleId: "role-super-admin", organizations: [] }],
				},
			],
			[
				"/api/users/csv",
				"氏名,メール,所属の組織名,ロール名,見られる組織名\n新規,new@example.com,架空商事株式会社,Owner,",
			],
		] as const) {
			const response = await request(app, path, {
				method: path.endsWith("csv")
					? "POST"
					: path === "/api/users"
						? "POST"
						: "PUT",
				...auth(cookie),
				body: typeof body === "string" ? body : JSON.stringify(body),
			});
			expect(response.status).toBe(403);
		}
	});
	it("counts active holders before allowing a non-last Owner suspension", async () => {
		const secondOwner = {
			...shiraishi,
			id: "user-second-owner",
			email: "second@example.com",
		};
		const app = makeApp({
			users: [aoyama, secondOwner],
			grants: [
				{
					userId: aoyama.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
				{
					userId: secondOwner.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			],
		});
		const { cookie } = await login(app);
		const response = await request(app, `/api/users/${aoyama.id}/status`, {
			method: "PUT",
			...authenticatedBody(cookie, { status: "suspended" }),
		});
		expect(response.status).toBe(200);
	});
	it("imports repeated email lines as two grants", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const csv =
			"氏名,メール,所属の組織名,ロール名,見られる組織名\n白石美咲,shiraishi.misaki@kakuu.example,開発,Owner,開発\n白石美咲,shiraishi.misaki@kakuu.example,開発,Owner,架空商事株式会社";
		const response = await request(app, "/api/users/csv?dryRun=false", {
			method: "POST",
			...auth(cookie),
			body: csv,
		});
		expect(response.status).toBe(201);
		expect((await json(response)).importedCount).toBe(2);
	});
	it.each([
		["unknown organization", "不存在,Owner"],
		["unknown role", "開発,不存在"],
		["foreign email", "開発,aoyama.hanako@platform.example"],
	])("reports %s as an error row without importing", async (_label, values) => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/users/csv?dryRun=false", {
			method: "POST",
			...auth(cookie),
			body: `氏名,メール,所属の組織名,ロール名,見られる組織名\n白石美咲,shiraishi.misaki@kakuu.example,${values}`,
		});
		expect(response.status).toBe(200);
		const result = await json(response);
		expect(result.errors).toHaveLength(1);
		expect(result.importedCount).toBe(0);
	});
	it("dryRun writes nothing and commit returns invitations", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const csv =
			"氏名,メール,所属の組織名,ロール名,見られる組織名\n白石美咲,shiraishi.misaki@kakuu.example,開発,Owner,開発";
		const dry = await request(app, "/api/users/csv?dryRun=true", {
			method: "POST",
			...auth(cookie),
			body: csv,
		});
		expect((await json(dry)).importedCount).toBe(0);
		const commit = await request(app, "/api/users/csv?dryRun=false", {
			method: "POST",
			...auth(cookie),
			body: csv,
		});
		expect((await json(commit)).invitations[0].invitationPath).toMatch(
			/^\/invitations\//,
		);
	});
});

describe("user status and filters contract", () => {
	it("blocks a suspended user from logging in", async () => {
		const app = makeApp({ users: [{ ...shiraishi, status: "suspended" }] });
		const result = await login(app, shiraishi.email);
		expect(result.response.status).toBe(401);
		expect(await json(result.response)).toEqual({
			error: { code: "invalidCredentials" },
		});
	});
	it("filters by q and organization", async () => {
		const app = makeApp({ users: [aoyama, shiraishi] });
		const { cookie } = await login(app);
		const response = await request(
			app,
			"/api/users?q=白石&organization=開発",
			auth(cookie),
		);
		expect(response.status).toBe(200);
		expect(await json(response)).toMatchObject({
			total: 1,
			users: [{ email: shiraishi.email }],
		});
	});
});
