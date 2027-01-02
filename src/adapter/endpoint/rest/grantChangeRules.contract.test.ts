import { describe, expect, it } from "vitest";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import {
	auth,
	authenticatedBody,
	development,
	inMemoryAuditDeps,
	shiraishi,
	json,
	login,
	makeApp,
	owner,
	request,
	root,
	aoyama,
	tenant,
} from "./testApp";

const paidSignUpExtra = (): FacilitatorExtraDeps =>
	({
		identity: {},
		accountSecurity: {},
		audit: inMemoryAuditDeps(),
		operatorErrors: {},
		paidSignUp: { signUp: {}, billing: {} },
		contracts: new InMemoryTenantContractRepository([]),
		usages: {},
		plans: [],
	}) as never;

const manager = {
	...shiraishi,
	id: "user-manager",
	name: "管理者",
	email: "manager@kakuu.example",
	organizationIds: [root.id],
};

const managerRole = {
	id: "role-manager",
	tenantId: tenant.id,
	name: "Manager",
	fixed: null,
	permissions: ["inviteAndManageUsers", "manageRoles"] as const,
};

const heldRole = {
	id: "role-held",
	tenantId: tenant.id,
	name: "Held",
	fixed: null,
	permissions: ["inviteAndManageUsers"] as const,
};

const paidRoles = [
	{
		roleId: "role-contract",
		name: "Contract",
		permission: "manageContract",
	},
	{
		roleId: "role-export",
		name: "Export",
		permission: "exportTenantData",
	},
	{
		roleId: "role-identity",
		name: "Identity",
		permission: "manageIdentityProvider",
	},
] as const;

const roleFixtures = paidRoles.map((role) => ({
	id: role.roleId,
	tenantId: tenant.id,
	name: role.name,
	fixed: null,
	permissions: [role.permission] as const,
}));

const managerAccess = {
	userId: manager.id,
	roleId: managerRole.id,
	organizations: [{ organizationId: root.id, includeChildren: true }],
};

const managerApp = () =>
	makeApp(
		{
			users: [aoyama, manager, shiraishi],
			roles: [owner, managerRole, heldRole, ...roleFixtures],
			grants: [
				{
					userId: aoyama.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
				managerAccess,
			],
		},
		{ extra: paidSignUpExtra() },
	);

const grantsBody = (roleId: string) => ({
	grants: [{ roleId, organizations: [] }],
});

const csvFor = (roleName: string) =>
	`氏名,メール,所属の組織名,ロール名,見られる組織名\n新規,new@example.com,${development.name},${roleName},`;

describe("grant changes that a manager may not make", () => {
	const routes = paidRoles.flatMap((role) => [
		{
			label: `PUT own grants with ${role.name}`,
			method: "PUT",
			path: `/api/users/${manager.id}`,
			body: grantsBody(role.roleId),
			roleId: role.roleId,
			permission: role.permission,
		},
		{
			label: `PUT own grants with ${heldRole.name}`,
			method: "PUT",
			path: `/api/users/${manager.id}/grants`,
			body: grantsBody(heldRole.id),
			roleId: heldRole.id,
			permission: "inviteAndManageUsers",
		},
		{
			label: `PUT other user with ${role.name}`,
			method: "PUT",
			path: `/api/users/${shiraishi.id}`,
			body: grantsBody(role.roleId),
			roleId: role.roleId,
			permission: role.permission,
		},
		{
			label: `PUT other user grants with ${role.name}`,
			method: "PUT",
			path: `/api/users/${shiraishi.id}/grants`,
			body: grantsBody(role.roleId),
			roleId: role.roleId,
			permission: role.permission,
		},
		{
			label: `POST user with ${role.name} grant`,
			method: "POST",
			path: "/api/users",
			body: {
				name: "新規",
				email: "new@example.com",
				organizationIds: [],
				grants: [{ roleId: role.roleId, organizations: [] }],
			},
			roleId: role.roleId,
			permission: role.permission,
		},
		{
			label: `POST user with ${role.name} roleIds`,
			method: "POST",
			path: "/api/users",
			body: {
				name: "新規",
				email: "new@example.com",
				organizationIds: [],
				roleIds: [role.roleId],
			},
			roleId: role.roleId,
			permission: role.permission,
		},
		{
			label: `POST CSV with ${role.name} row`,
			method: "POST",
			path: "/api/users/csv",
			csv: csvFor(role.name),
			roleId: role.roleId,
			permission: role.permission,
		},
		{
			label: `POST role with ${role.permission}`,
			method: "POST",
			path: "/api/roles",
			body: { name: `New ${role.name}`, permissions: [role.permission] },
			roleId: role.roleId,
			permission: role.permission,
		},
		{
			label: `PUT role ${role.name} with its permission`,
			method: "PUT",
			path: `/api/roles/${role.roleId}`,
			body: { permissions: [role.permission, "viewMeetingRecords"] },
			roleId: role.roleId,
			permission: role.permission,
		},
		{
			label: `PUT role ${role.name} rename`,
			method: "PUT",
			path: `/api/roles/${role.roleId}`,
			body: { name: "Renamed", permissions: [] },
			roleId: role.roleId,
			permission: role.permission,
		},
		{
			label: `DELETE role ${role.name}`,
			method: "DELETE",
			path: `/api/roles/${role.roleId}`,
			roleId: role.roleId,
			permission: role.permission,
		},
	]);

	it.each(routes)(
		"refuses $label by a manager lacking the permission",
		async (route) => {
			const app = managerApp();
			const { cookie } = await login(app, manager.email);
			const init =
				"csv" in route
					? {
							method: route.method,
							headers: { cookie, "content-type": "text/csv" },
							body: route.csv,
						}
					: route.method === "DELETE"
						? { method: "DELETE", ...auth(cookie) }
						: {
								method: route.method,
								...authenticatedBody(cookie, route.body),
							};
			const response = await request(app, route.path, init);
			expect(response.status).toBe(403);
			expect((await json(response)).error.code).toBe("forbidden");
		},
	);

	it.each([
		{
			label: "own grants with a held role",
			path: `/api/users/${manager.id}/grants`,
			body: grantsBody(heldRole.id),
		},
		{
			label: "own grants with no role",
			path: `/api/users/${manager.id}/grants`,
			body: { grants: [] },
		},
		{
			label: "own PUT with a held role",
			path: `/api/users/${manager.id}`,
			body: grantsBody(heldRole.id),
		},
	])("refuses to change $label", async ({ path, body }) => {
		const app = managerApp();
		const { cookie } = await login(app, manager.email);
		const response = await request(app, path, {
			method: "PUT",
			...authenticatedBody(cookie, body),
		});
		expect(response.status).toBe(403);
	});

	it("allows a manager to grant and edit only roles of permissions it holds", async () => {
		const app = managerApp();
		const { cookie } = await login(app, manager.email);
		const grant = await request(app, `/api/users/${shiraishi.id}/grants`, {
			method: "PUT",
			...authenticatedBody(cookie, grantsBody(heldRole.id)),
		});
		expect(grant.status).toBe(200);
		const edit = await request(app, `/api/roles/${heldRole.id}`, {
			method: "PUT",
			...authenticatedBody(cookie, { permissions: ["inviteAndManageUsers"] }),
		});
		expect(edit.status).toBe(200);
	});

	it.each(paidRoles)(
		"lets an Owner grant and edit $name",
		async ({ roleId, permission }) => {
			const app = makeApp(
				{
					users: [aoyama, shiraishi],
					roles: [owner, heldRole, ...roleFixtures],
					grants: [
						{
							userId: aoyama.id,
							roleId: owner.id,
							organizations: [
								{ organizationId: root.id, includeChildren: true },
							],
						},
					],
				},
				{ extra: paidSignUpExtra() },
			);
			const { cookie } = await login(app);
			const grant = await request(app, `/api/users/${shiraishi.id}/grants`, {
				method: "PUT",
				...authenticatedBody(cookie, grantsBody(roleId)),
			});
			expect(grant.status).toBe(200);
			const edit = await request(app, `/api/roles/${roleId}`, {
				method: "PUT",
				...authenticatedBody(cookie, { permissions: [permission] }),
			});
			expect(edit.status).toBe(200);
		},
	);
});
