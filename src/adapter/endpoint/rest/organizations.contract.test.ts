import { describe, expect, it } from "vitest";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import {
	aoyama,
	auth,
	development,
	inMemoryAuditDeps,
	json,
	login,
	makeApp,
	request,
	root,
	tenant,
} from "./testApp";

const paidSignUpExtra = {
	identity: {},
	accountSecurity: {},
	audit: inMemoryAuditDeps(),
	operatorErrors: {},
	paidSignUp: { signUp: {}, billing: {} },
	contracts: new InMemoryTenantContractRepository([]),
	usages: {},
	plans: [],
} as unknown as FacilitatorExtraDeps;

const signInScoped = async (
	permissions: string[],
	paidSignUp: boolean,
	organizations: { organizationId: string; includeChildren: boolean }[],
) => {
	const role = {
		id: "role-scoped",
		tenantId: tenant.id,
		name: "Scoped",
		fixed: null,
		permissions,
	};
	const app = makeApp(
		{
			users: [aoyama],
			roles: [role],
			grants: [{ userId: aoyama.id, roleId: role.id, organizations }],
		},
		paidSignUp ? { extra: paidSignUpExtra } : {},
	);
	const { cookie } = await login(app);
	return { app, cookie };
};

describe("organizations REST contract", () => {
	it.each(
		[
			{ permissions: ["viewMeetingRecords"], status: 403 },
			{ permissions: [], status: 403 },
			{ permissions: ["manageRoles", "manageTenantSettings"], status: 403 },
			{ permissions: ["manageOrganizationsAndUsers"], status: 200 },
			{ permissions: ["manageOrganizations"], status: 200 },
			{ permissions: ["inviteAndManageUsers"], status: 200 },
		].flatMap((row) =>
			[true, false].map((paidSignUp) => ({ ...row, paidSignUp })),
		),
	)(
		"answers the organization list with $status to a user holding $permissions with paid sign-up $paidSignUp",
		async ({ permissions, status, paidSignUp }) => {
			const { app, cookie } = await signInScoped(permissions, paidSignUp, [
				{ organizationId: development.id, includeChildren: false },
			]);
			const response = await request(app, "/api/organizations", auth(cookie));
			expect(response.status).toBe(status);
			const body = JSON.stringify(await json(response));
			expect(body.includes(development.name)).toBe(status === 200);
			expect(body).not.toContain(root.name);
		},
	);

	it.each(
		[
			"manageOrganizationsAndUsers",
			"manageOrganizations",
			"inviteAndManageUsers",
		].flatMap((permission) =>
			[true, false].map((paidSignUp) => ({ permission, paidSignUp })),
		),
	)(
		"limits the organization list to the granted organizations of a holder of $permission with paid sign-up $paidSignUp",
		async ({ permission, paidSignUp }) => {
			const { app, cookie } = await signInScoped([permission], paidSignUp, [
				{ organizationId: development.id, includeChildren: false },
			]);
			const { organizations } = await json(
				await request(app, "/api/organizations", auth(cookie)),
			);
			expect(organizations).toEqual([
				expect.objectContaining({ id: development.id, memberCount: 0 }),
			]);
		},
	);

	it.each([
		{ includeChildren: true, names: [root.name, development.name] },
		{ includeChildren: false, names: [root.name] },
	])(
		"lists $names to a manager granted the root with children $includeChildren",
		async ({ includeChildren, names }) => {
			const { app, cookie } = await signInScoped(
				["manageOrganizationsAndUsers"],
				false,
				[{ organizationId: root.id, includeChildren }],
			);
			const { organizations } = await json(
				await request(app, "/api/organizations", auth(cookie)),
			);
			expect(
				organizations.map(
					(organization: { name: string }) => organization.name,
				),
			).toEqual(names);
		},
	);

	it("limits the organization CSV to the granted organizations without naming a hidden parent", async () => {
		const { app, cookie } = await signInScoped(["manageOrganizations"], false, [
			{ organizationId: development.id, includeChildren: false },
		]);
		const response = await request(app, "/api/organizations/csv", auth(cookie));
		expect(await response.text()).toBe(
			`組織名,親の組織名\n${development.name},表示できない組織`,
		);
	});

	it("denies organization CSV without permission", async () => {
		const app = makeApp({ roles: [], grants: [] });
		const { cookie } = await login(app);
		const response = await request(app, "/api/organizations/csv?dryRun=false", {
			method: "POST",
			...auth(cookie),
			body: "組織名,親の組織名\n開発,架空商事株式会社",
		});
		expect(response.status).toBe(403);
		expect((await json(response)).error.code).toBe("forbidden");
	});
	it("returns memberCount", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const result = await json(
			await request(app, "/api/organizations", auth(cookie)),
		);
		expect(result.organizations[0]).toHaveProperty("memberCount");
	});
	it("returns the CSV header", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/organizations/csv", auth(cookie));
		expect(response.status).toBe(200);
		expect((await response.text()).split("\n")[0]).toBe("組織名,親の組織名");
	});
	it("dryRun writes nothing", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/organizations/csv?dryRun=true", {
			method: "POST",
			...auth(cookie),
			body: "組織名,親の組織名\n企画,架空商事株式会社",
		});
		expect((await json(response)).importedCount).toBe(0);
		expect(
			(await json(await request(app, "/api/organizations", auth(cookie))))
				.organizations,
		).not.toContainEqual(expect.objectContaining({ name: "企画" }));
	});
	it("commit keeps existing ids and organizations absent from file", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/organizations/csv?dryRun=false", {
			method: "POST",
			...auth(cookie),
			body: "組織名,親の組織名\n架空商事株式会社,\n開発,架空商事株式会社",
		});
		expect((await json(response)).importedCount).toBe(2);
		const rows = (
			await json(await request(app, "/api/organizations", auth(cookie)))
		).organizations;
		expect(
			rows.find((row: { name: string }) => row.name === root.name).id,
		).toBe(root.id);
	});
	it.each([
		["unknown parent", "開発,不存在"],
		["duplicate name", "架空商事株式会社,\n架空商事株式会社,"],
		["cycle", "A,B\nB,A"],
		["empty name", ",架空商事株式会社"],
	])("returns an error row for %s", async (_label, rows) => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/organizations/csv?dryRun=true", {
			method: "POST",
			...auth(cookie),
			body: `組織名,親の組織名\n${rows}`,
		});
		expect((await json(response)).errors.length).toBeGreaterThan(0);
	});
	it("accepts BOM and quoted fields", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/organizations/csv?dryRun=false", {
			method: "POST",
			...auth(cookie),
			body: '\ufeff組織名,親の組織名\n"開発","架空商事株式会社"',
		});
		expect(response.status).toBe(200);
		expect((await json(response)).importedCount).toBe(1);
	});
});
