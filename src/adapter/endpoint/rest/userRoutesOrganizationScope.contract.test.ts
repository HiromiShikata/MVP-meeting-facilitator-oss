import { describe, expect, it } from "vitest";
import {
	auth,
	authenticatedBody,
	json,
	login,
	makeApp,
	request,
	aoyama,
	development,
	owner,
	root,
	shiraishi,
	tenant,
} from "./testApp";

const managerRole = {
	id: "role-manager",
	tenantId: tenant.id,
	name: "Manager",
	fixed: null,
	permissions: ["inviteAndManageUsers"] as const,
};

const memberRole = {
	id: "role-member",
	tenantId: tenant.id,
	name: "Member",
	fixed: null,
	permissions: [] as const,
};

const manager = {
	...shiraishi,
	id: "user-manager",
	email: "manager@kakuu.example",
	organizationIds: [development.id],
};

const child = {
	id: "organization-development-child",
	tenantId: tenant.id,
	name: "開発子組織",
	parentId: development.id,
};

const childUser = {
	...shiraishi,
	id: "user-child",
	email: "child@kakuu.example",
	organizationIds: [child.id],
};

const unmanagedUser = {
	...aoyama,
	id: "user-unmanaged",
	email: "unmanaged@kakuu.example",
	name: "管理外ユーザー",
};

function scopedApp(
	users = [aoyama, manager, shiraishi],
	extraGrants = [],
	managerOrganizations = [
		{ organizationId: development.id, includeChildren: true },
	],
) {
	return makeApp({
		users,
		roles: [owner, managerRole, memberRole],
		organizations: [root, development, child],
		grants: [
			{
				userId: aoyama.id,
				roleId: owner.id,
				organizations: [{ organizationId: root.id, includeChildren: true }],
			},
			{
				userId: manager.id,
				roleId: managerRole.id,
				organizations: managerOrganizations,
			},
			...extraGrants,
		],
	});
}

describe("user route organization scope contract", () => {
	it("criterion 1 lists only managed users while owners and tenant-wide managers list everyone", async () => {
		const tenantWideManager = {
			...manager,
			id: "user-tenant-wide-manager",
			email: "tenant-wide-manager@kakuu.example",
		};
		const app = makeApp({
			users: [aoyama, manager, shiraishi, tenantWideManager],
			roles: [owner, managerRole],
			grants: [
				{
					userId: aoyama.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
				{
					userId: manager.id,
					roleId: managerRole.id,
					organizations: [
						{ organizationId: development.id, includeChildren: false },
					],
				},
				{
					userId: tenantWideManager.id,
					roleId: managerRole.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			],
		});
		for (const testCase of [
			{ email: manager.email, ids: [manager.id, shiraishi.id] },
			{
				email: aoyama.email,
				ids: [aoyama.id, manager.id, shiraishi.id, tenantWideManager.id],
			},
			{
				email: tenantWideManager.email,
				ids: [aoyama.id, manager.id, shiraishi.id, tenantWideManager.id],
			},
		]) {
			const { cookie } = await login(app, testCase.email);
			const response = await request(app, "/api/users", auth(cookie));
			expect(response.status).toBe(200);
			expect(
				(await json(response)).users.map((user: { id: string }) => user.id),
			).toEqual(testCase.ids);
		}
	});

	it("criterion 1 shows no users to a manager whose grant lists no organization", async () => {
		const noOrganizationManager = {
			...manager,
			id: "user-no-organization-manager",
			email: "no-organization-manager@kakuu.example",
		};
		const app = makeApp({
			users: [aoyama, manager, shiraishi, noOrganizationManager],
			roles: [owner, managerRole],
			grants: [
				{
					userId: aoyama.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
				{
					userId: manager.id,
					roleId: managerRole.id,
					organizations: [
						{ organizationId: development.id, includeChildren: false },
					],
				},
				{
					userId: noOrganizationManager.id,
					roleId: managerRole.id,
					organizations: [],
				},
			],
		});
		const { cookie } = await login(app, noOrganizationManager.email);
		const list = await json(await request(app, "/api/users", auth(cookie)));
		expect(list.users).toEqual([]);
		const detail = await request(
			app,
			`/api/users/${shiraishi.id}`,
			auth(cookie),
		);
		expect(detail.status).toBe(404);
		expect((await json(detail)).error.code).toBe("notFound");
	});

	it("criterion 2 honors child organization scope in detail and every change", async () => {
		const app = scopedApp(
			[aoyama, manager, childUser],
			[
				{
					userId: childUser.id,
					roleId: memberRole.id,
					organizations: [{ organizationId: child.id, includeChildren: false }],
				},
			],
		);
		const { cookie } = await login(app, manager.email);
		const detail = await request(
			app,
			`/api/users/${childUser.id}`,
			auth(cookie),
		);
		expect(detail.status).toBe(200);
		expect((await json(detail)).user.organizations).toEqual([
			{ id: child.id, name: child.name },
		]);
		const list = await json(await request(app, "/api/users", auth(cookie)));
		expect(list.users.map((user: { id: string }) => user.id)).toContain(
			childUser.id,
		);
		const update = await request(app, `/api/users/${childUser.id}`, {
			method: "PUT",
			...authenticatedBody(cookie, { name: "更新済み" }),
		});
		const status = await request(app, `/api/users/${childUser.id}/status`, {
			method: "PUT",
			...authenticatedBody(cookie, { status: "suspended" }),
		});
		const grants = await request(app, `/api/users/${childUser.id}/grants`, {
			method: "PUT",
			...authenticatedBody(cookie, {
				grants: [
					{
						roleId: memberRole.id,
						organizations: [
							{ organizationId: child.id, includeChildren: false },
						],
					},
				],
			}),
		});
		expect(update.status).toBe(200);
		expect(status.status).toBe(200);
		expect(grants.status).toBe(200);
	});

	it("criterion 2 hides and rejects child organization users when the grant does not include children", async () => {
		const app = scopedApp(
			[aoyama, manager, childUser],
			[
				{
					userId: manager.id,
					roleId: managerRole.id,
					organizations: [
						{ organizationId: development.id, includeChildren: false },
					],
				},
				{
					userId: childUser.id,
					roleId: memberRole.id,
					organizations: [{ organizationId: child.id, includeChildren: false }],
				},
			],
			[],
		);
		const { cookie } = await login(app, manager.email);
		const list = await json(await request(app, "/api/users", auth(cookie)));
		expect(list.users.map((user: { id: string }) => user.id)).not.toContain(
			childUser.id,
		);
		const detail = await request(
			app,
			`/api/users/${childUser.id}`,
			auth(cookie),
		);
		expect(detail.status).toBe(404);
		expect((await json(detail)).error.code).toBe("notFound");
		const status = await request(app, `/api/users/${childUser.id}/status`, {
			method: "PUT",
			...authenticatedBody(cookie, { status: "suspended" }),
		});
		const grants = await request(app, `/api/users/${childUser.id}/grants`, {
			method: "PUT",
			...authenticatedBody(cookie, { grants: [] }),
		});
		expect(status.status).toBe(404);
		expect((await json(status)).error.code).toBe("notFound");
		expect(grants.status).toBe(404);
		expect((await json(grants)).error.code).toBe("notFound");
		const { cookie: ownerCookie } = await login(app, aoyama.email);
		const unchanged = await json(
			await request(app, `/api/users/${childUser.id}`, auth(ownerCookie)),
		);
		expect(unchanged.user).toMatchObject({
			name: childUser.name,
			status: childUser.status,
		});
		expect(unchanged.user.grants).toEqual([
			expect.objectContaining({
				roleId: memberRole.id,
				organizations: [{ organizationId: child.id, includeChildren: false }],
			}),
		]);
	});

	it.each([
		["detail", "GET", (id: string) => `/api/users/${id}`, {}],
		["update", "PUT", (id: string) => `/api/users/${id}`, { name: "変更不可" }],
		[
			"status",
			"PUT",
			(id: string) => `/api/users/${id}/status`,
			{ status: "suspended" },
		],
		[
			"grants",
			"PUT",
			(id: string) => `/api/users/${id}/grants`,
			{ grants: [] },
		],
	] as const)(
		"criterion 3 rejects an unmanaged user on %s without changing it",
		async (_label, method, path, body) => {
			const app = scopedApp(
				[aoyama, manager, unmanagedUser],
				[
					{
						userId: unmanagedUser.id,
						roleId: memberRole.id,
						organizations: [
							{ organizationId: root.id, includeChildren: false },
						],
					},
				],
			);
			const { cookie } = await login(app, manager.email);
			const response = await request(
				app,
				path(unmanagedUser.id),
				method === "GET"
					? auth(cookie)
					: {
							method,
							...authenticatedBody(cookie, body),
						},
			);
			expect(response.status).toBe(404);
			expect((await json(response)).error.code).toBe("notFound");
			const { cookie: ownerCookie } = await login(app, aoyama.email);
			const unchanged = await json(
				await request(app, `/api/users/${unmanagedUser.id}`, auth(ownerCookie)),
			);
			expect(unchanged.user).toMatchObject({
				name: unmanagedUser.name,
				status: unmanagedUser.status,
			});
			expect(unchanged.user.grants).toEqual([
				expect.objectContaining({
					roleId: memberRole.id,
					organizations: [{ organizationId: root.id, includeChildren: false }],
				}),
			]);
		},
	);

	it("criterion 4 rejects moving a user or assigning a role into an unmanaged organization", async () => {
		const app = scopedApp(
			[aoyama, manager, shiraishi],
			[
				{
					userId: shiraishi.id,
					roleId: memberRole.id,
					organizations: [
						{ organizationId: development.id, includeChildren: false },
					],
				},
			],
		);
		const { cookie } = await login(app, manager.email);
		for (const [path, body] of [
			[`/api/users/${shiraishi.id}`, { organizationId: root.id }],
			[
				`/api/users/${shiraishi.id}/grants`,
				{
					grants: [
						{
							roleId: memberRole.id,
							organizations: [
								{ organizationId: root.id, includeChildren: false },
							],
						},
					],
				},
			],
		] as const) {
			const response = await request(app, path, {
				method: "PUT",
				...authenticatedBody(cookie, body),
			});
			expect(response.status).toBe(403);
			expect((await json(response)).error.code).toBe("forbidden");
		}
		const { cookie: ownerCookie } = await login(app, aoyama.email);
		const unchanged = await json(
			await request(app, `/api/users/${shiraishi.id}`, auth(ownerCookie)),
		);
		expect(unchanged.user.organizationId).toBe(development.id);
		expect(unchanged.user.grants[0].organizations[0].organizationId).toBe(
			development.id,
		);
	});

	it("criterion 5 shows a user in both scopes but rejects unmanaged membership and role changes", async () => {
		const dualScopeUser = {
			...shiraishi,
			id: "user-dual-scope",
			email: "dual-scope@kakuu.example",
			organizationIds: [development.id, root.id],
		};
		const app = scopedApp(
			[aoyama, manager, dualScopeUser],
			[
				{
					userId: dualScopeUser.id,
					roleId: memberRole.id,
					organizations: [
						{ organizationId: development.id, includeChildren: false },
						{ organizationId: root.id, includeChildren: false },
					],
				},
			],
		);
		const { cookie } = await login(app, manager.email);
		const detail = await json(
			await request(app, `/api/users/${dualScopeUser.id}`, auth(cookie)),
		);
		expect(detail.user.organizationIds).toEqual(
			expect.arrayContaining([development.id, root.id]),
		);
		for (const [path, body] of [
			[`/api/users/${dualScopeUser.id}`, { organizationId: root.id }],
			[
				`/api/users/${dualScopeUser.id}/grants`,
				{
					grants: [
						{
							roleId: memberRole.id,
							organizations: [
								{ organizationId: root.id, includeChildren: false },
							],
						},
					],
				},
			],
		] as const) {
			const response = await request(app, path, {
				method: "PUT",
				...authenticatedBody(cookie, body),
			});
			expect(response.status).toBe(403);
			expect((await json(response)).error.code).toBe("forbidden");
		}
	});

	it("criterion 6 keeps another tenant user unreachable on list, detail, update, status, and grants", async () => {
		const foreignUser = {
			...shiraishi,
			tenantId: "tenant-other",
			id: "user-foreign",
			email: "foreign@other.example",
		};
		const app = makeApp({
			tenants: [
				tenant,
				{
					id: "tenant-other",
					slug: "other",
					companyName: "架空商事株式会社",
					retentionDays: null,
					status: "active",
				},
			],
			users: [aoyama, foreignUser],
			roles: [owner],
			grants: [
				{
					userId: aoyama.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			],
		});
		const { cookie } = await login(app, aoyama.email);
		const list = await json(await request(app, "/api/users", auth(cookie)));
		expect(
			list.users.some((user: { id: string }) => user.id === foreignUser.id),
		).toBe(false);
		for (const [path, body] of [
			[`/api/users/${foreignUser.id}`, null],
			[`/api/users/${foreignUser.id}`, { name: "変更不可" }],
			[`/api/users/${foreignUser.id}/status`, { status: "suspended" }],
			[`/api/users/${foreignUser.id}/grants`, { grants: [] }],
		] as const) {
			const response = await request(
				app,
				path,
				body === null
					? auth(cookie)
					: { method: "PUT", ...authenticatedBody(cookie, body) },
			);
			expect(response.status).toBe(404);
			expect((await json(response)).error.code).toBe("notFound");
		}
	});

	it("criterion 7 applies organization scope to invitations and CSV import", async () => {
		const app = scopedApp();
		const { cookie } = await login(app, manager.email);
		const invitation = await request(app, "/api/users", {
			method: "POST",
			...authenticatedBody(cookie, {
				name: "招待不可",
				email: "invited@kakuu.example",
				organizationIds: [root.id],
				grants: [],
			}),
		});
		expect(invitation.status).toBe(403);
		expect((await json(invitation)).error.code).toBe("forbidden");
		const csv = await request(app, "/api/users/csv?dryRun=false", {
			method: "POST",
			...auth(cookie),
			body: "氏名,メール,所属の組織名,ロール名,見られる組織名\nCSV不可,csv-denied@kakuu.example,架空商事株式会社,Member,架空商事株式会社",
		});
		expect(csv.status).toBe(403);
		expect((await json(csv)).error.code).toBe("forbidden");
		const { cookie: ownerCookie } = await login(app, aoyama.email);
		const users = await json(
			await request(app, "/api/users", auth(ownerCookie)),
		);
		expect(
			users.users.some(
				(user: { email: string }) => user.email === "invited@kakuu.example",
			),
		).toBe(false);
		expect(
			users.users.some(
				(user: { email: string }) => user.email === "csv-denied@kakuu.example",
			),
		).toBe(false);
	});
});
