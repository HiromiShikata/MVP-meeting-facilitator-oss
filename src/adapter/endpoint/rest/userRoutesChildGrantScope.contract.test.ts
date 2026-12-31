import { describe, expect, it } from "vitest";
import {
	aoyama,
	auth,
	authenticatedBody,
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

const child = {
	id: "organization-development-child",
	tenantId: tenant.id,
	name: "開発子組織",
	parentId: development.id,
};

const manager = {
	...shiraishi,
	id: "user-manager",
	email: "manager@kakuu.example",
	organizationIds: [development.id],
};

function scopedApp(managerIncludesChildren: boolean) {
	return makeApp({
		users: [aoyama, manager, shiraishi],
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
				organizations: [
					{
						organizationId: development.id,
						includeChildren: managerIncludesChildren,
					},
				],
			},
		],
	});
}

describe("child organisation grant scope contract", () => {
	it("gives a grant that includes children only when the giver manages every child organisation", async () => {
		const testCases = [
			{
				name: "refuses a child grant from a manager without child scope",
				managerIncludesChildren: false,
				grantIncludesChildren: true,
				status: 403,
				roleNames: [],
			},
			{
				name: "accepts a child grant from a manager with child scope",
				managerIncludesChildren: true,
				grantIncludesChildren: true,
				status: 200,
				roleNames: ["Member"],
			},
			{
				name: "accepts a grant without children from a manager without child scope",
				managerIncludesChildren: false,
				grantIncludesChildren: false,
				status: 200,
				roleNames: ["Member"],
			},
		];
		for (const testCase of testCases) {
			const app = scopedApp(testCase.managerIncludesChildren);
			const { cookie } = await login(app, manager.email);
			const response = await request(
				app,
				`/api/users/${shiraishi.id}/grants`,
				{
					method: "PUT",
					...authenticatedBody(cookie, {
						grants: [
							{
								roleId: memberRole.id,
								organizations: [
									{
										organizationId: development.id,
										includeChildren: testCase.grantIncludesChildren,
									},
								],
							},
						],
					}),
				},
			);
			expect(response.status, testCase.name).toBe(testCase.status);
			const { cookie: ownerCookie } = await login(app, aoyama.email);
			const detail = await json(
				await request(app, `/api/users/${shiraishi.id}`, auth(ownerCookie)),
			);
			expect(detail.user.roleNames, testCase.name).toEqual(
				testCase.roleNames,
			);
		}
	});

	it("refuses an invitation carrying a child grant the inviter does not manage", async () => {
		const app = scopedApp(false);
		const { cookie } = await login(app, manager.email);
		const response = await request(app, "/api/users", {
			method: "POST",
			...authenticatedBody(cookie, {
				name: "子組織招待",
				email: "child-invite@kakuu.example",
				organizationIds: [development.id],
				grants: [
					{
						roleId: memberRole.id,
						organizations: [
							{ organizationId: development.id, includeChildren: true },
						],
					},
				],
			}),
		});
		expect(response.status).toBe(403);
		expect((await json(response)).error.code).toBe("forbidden");
	});
});
