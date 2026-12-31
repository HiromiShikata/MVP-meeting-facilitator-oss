import { describe, expect, it } from "vitest";
import {
	aoyama,
	auth,
	development,
	json,
	login,
	makeApp,
	request,
	root,
	tenant,
} from "./testApp";

describe("organizations REST contract", () => {
	it.each([
		{ permissions: ["viewMeetingRecords"], status: 403 },
		{ permissions: [], status: 403 },
		{ permissions: ["manageRoles", "manageTenantSettings"], status: 403 },
		{ permissions: ["manageOrganizationsAndUsers"], status: 200 },
		{ permissions: ["manageOrganizations"], status: 200 },
		{ permissions: ["inviteAndManageUsers"], status: 200 },
	])(
		"answers the organization list with $status to a user holding $permissions",
		async ({ permissions, status }) => {
			const role = {
				id: "role-limited",
				tenantId: tenant.id,
				name: "Limited",
				fixed: null,
				permissions,
			};
			const app = makeApp({
				users: [aoyama],
				roles: [role],
				grants: [
					{
						userId: aoyama.id,
						roleId: role.id,
						organizations: [
							{ organizationId: development.id, includeChildren: false },
						],
					},
				],
			});
			const { cookie } = await login(app);
			const response = await request(app, "/api/organizations", auth(cookie));
			expect(response.status).toBe(status);
			const body = JSON.stringify(await json(response));
			expect(body.includes(root.name)).toBe(status === 200);
		},
	);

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
