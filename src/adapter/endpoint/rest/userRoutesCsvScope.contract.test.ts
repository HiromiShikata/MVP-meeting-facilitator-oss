import { describe, expect, it } from "vitest";
import {
	aoyama,
	auth,
	development,
	json,
	login,
	makeApp,
	owner,
	request,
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

const unmanagedUser = {
	...shiraishi,
	id: "user-unmanaged",
	email: "unmanaged@kakuu.example",
	name: "管理外ユーザー",
	organizationIds: [root.id],
};

const csvHeader = "氏名,メール,所属の組織名,ロール名,見られる組織名";

function scopedApp() {
	return makeApp({
		users: [aoyama, manager, shiraishi, unmanagedUser],
		roles: [owner, managerRole, memberRole],
		organizations: [root, development],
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
		],
	});
}

describe("CSV import organisation scope contract", () => {
	it("refuses the whole import, writing nothing, when a row names an existing user outside the managed organisations", async () => {
		const refusedImports = [
			{
				name: "a single row naming the unmanaged user",
				rows: ["管理外更新,unmanaged@kakuu.example,開発,Member,開発"],
			},
			{
				name: "a managed new user followed by the unmanaged user",
				rows: [
					"新規,new-user@kakuu.example,開発,Member,開発",
					"管理外更新,unmanaged@kakuu.example,開発,Member,開発",
				],
			},
		];
		for (const testCase of refusedImports) {
			const app = scopedApp();
			const { cookie } = await login(app, manager.email);
			const response = await request(app, "/api/users/csv?dryRun=false", {
				method: "POST",
				...auth(cookie),
				body: [csvHeader, ...testCase.rows].join("\n"),
			});
			expect(response.status, testCase.name).toBe(403);
			expect((await json(response)).error.code, testCase.name).toBe(
				"forbidden",
			);
			const { cookie: ownerCookie } = await login(app, aoyama.email);
			const users = (
				await json(await request(app, "/api/users", auth(ownerCookie)))
			).users as { email: string; name: string }[];
			expect(
				users.find((user) => user.email === unmanagedUser.email)?.name,
				testCase.name,
			).toBe(unmanagedUser.name);
			expect(
				users.some((user) => user.email === "new-user@kakuu.example"),
				testCase.name,
			).toBe(false);
		}
	});

	it("still imports a row naming a user inside the managed organisations", async () => {
		const app = scopedApp();
		const { cookie } = await login(app, manager.email);
		const response = await request(app, "/api/users/csv?dryRun=false", {
			method: "POST",
			...auth(cookie),
			body: [
				csvHeader,
				"白石更新,shiraishi.misaki@kakuu.example,開発,Member,開発",
			].join("\n"),
		});
		expect(response.status).toBe(201);
		expect((await json(response)).updatedCount).toBe(1);
	});
});
