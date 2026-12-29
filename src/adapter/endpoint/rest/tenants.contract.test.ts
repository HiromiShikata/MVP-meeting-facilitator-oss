import { describe, expect, it } from "vitest";
import {
	auth,
	authenticatedBody,
	json,
	login,
	makeApp,
	owner,
	request,
	aoyama,
	superAdmin,
	tenant,
} from "./testApp";

describe("tenants REST contract", () => {
	it("authenticates before requiring the bot address", async () => {
		const app = makeApp({}, { meetingBotAddress: null });
		const response = await request(app, "/api/admin/tenants", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({}),
		});
		expect(response.status).toBe(401);
	});
	it("requires manageTenantSettings for tenant PUT", async () => {
		const app = makeApp({ roles: [], grants: [] });
		const { cookie } = await login(app);
		const response = await request(app, "/api/tenant", {
			method: "PUT",
			...authenticatedBody(cookie, {
				companyName: tenant.companyName,
				retentionDays: null,
			}),
		});
		expect(response.status).toBe(403);
		expect((await json(response)).error.code).toBe("forbidden");
	});
	it.each([
		["null", null],
		["positive", 30],
	])("accepts retentionDays %s", async (_label, retentionDays) => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/tenant", {
			method: "PUT",
			...authenticatedBody(cookie, {
				companyName: tenant.companyName,
				retentionDays,
			}),
		});
		expect(response.status).toBe(200);
	});
	it.each([0, -1])("rejects retentionDays %s", async (retentionDays) => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/tenant", {
			method: "PUT",
			...authenticatedBody(cookie, {
				companyName: tenant.companyName,
				retentionDays,
			}),
		});
		expect(response.status).toBe(422);
		expect((await json(response)).error.code).toBe("invalidRetentionDays");
	});
	it("denies every admin route to a non-SuperAdmin", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		for (const [method, path] of [
			["GET", "/api/admin/tenants"],
			["POST", "/api/admin/tenants"],
			["GET", "/api/admin/tenants/kakuu"],
			["PUT", "/api/admin/tenants/kakuu"],
			["PUT", "/api/admin/tenants/kakuu/status"],
		] as const) {
			const init =
				method === "GET"
					? auth(cookie)
					: { method, ...authenticatedBody(cookie, {}) };
			const response = await request(app, path, init);
			expect(response.status).toBe(403);
			expect((await json(response)).error.code).toBe("forbidden");
		}
	});
	it("creates a tenant with invitationPath, root organization and Owner", async () => {
		const app = makeApp({
			roles: [
				{
					id: "role-super-admin",
					tenantId: tenant.id,
					name: "SuperAdmin",
					fixed: "superAdmin",
					permissions: ["manageTenantSettings"],
				},
			],
			grants: [
				{ userId: aoyama.id, roleId: "role-super-admin", organizations: [] },
			],
		});
		const { cookie } = await login(app);
		const response = await request(app, "/api/admin/tenants", {
			method: "POST",
			...authenticatedBody(cookie, {
				companyName: "架空商事株式会社",
				slug: "new-tenant",
				ownerName: "白石美咲",
				ownerEmail: "shiraishi.misaki@kakuu.example",
			}),
		});
		expect(response.status).toBe(201);
		expect((await json(response)).invitationPath).toMatch(/^\/invitations\//);
	});
	it("creates the default facilitators and preserves invitation roles through acceptance", async () => {
		const app = makeApp({
			roles: [{ ...superAdmin, permissions: ["manageTenantSettings"] }],
			grants: [{ userId: aoyama.id, roleId: superAdmin.id, organizations: [] }],
		});
		const { cookie } = await login(app);
		const created = await request(app, "/api/admin/tenants", {
			method: "POST",
			...authenticatedBody(cookie, {
				companyName: "新規会社",
				slug: "new-facilitator-tenant",
				ownerName: "白石美咲",
				ownerEmail: "shiraishi.misaki@kakuu.example",
			}),
		});
		expect(created.status).toBe(201);
		const invitationPath = (await json(created)).invitationPath;
		const detail = await request(
			app,
			"/api/admin/tenants/new-facilitator-tenant",
			auth(cookie),
		);
		expect((await json(detail)).facilitators).toHaveLength(3);
		const accepted = await request(app, "/api/invitations/accept", {
			method: "POST",
			...authenticatedBody("", {
				invitationToken: invitationPath.split("/").at(-1),
				password: "InvitationPassword-2026",
			}),
		});
		expect(accepted.status).toBe(201);
	});
	it("rejects duplicate slug and invalid slug", async () => {
		const app = makeApp({
			roles: [
				{
					id: "role-super-admin",
					tenantId: tenant.id,
					name: "SuperAdmin",
					fixed: "superAdmin",
					permissions: ["manageTenantSettings"],
				},
			],
			grants: [
				{ userId: aoyama.id, roleId: "role-super-admin", organizations: [] },
			],
		});
		const { cookie } = await login(app);
		for (const [slug, code, status] of [
			[tenant.slug, "slugTaken", 409],
			["Bad Slug", "invalidSlug", 422] as const,
		]) {
			const response = await request(app, "/api/admin/tenants", {
				method: "POST",
				...authenticatedBody(cookie, {
					companyName: "架空商事株式会社",
					slug,
					ownerName: "白石美咲",
					ownerEmail: "shiraishi.misaki@kakuu.example",
				}),
			});
			expect(response.status).toBe(status);
			expect((await json(response)).error.code).toBe(code);
		}
	});
	it("returns tenant detail with the owner's name and users", async () => {
		const app = makeApp({
			roles: [owner, superAdmin],
			grants: [
				{ userId: aoyama.id, roleId: owner.id, organizations: [] },
				{ userId: aoyama.id, roleId: superAdmin.id, organizations: [] },
			],
		});
		const { cookie } = await login(app);
		const response = await request(
			app,
			"/api/admin/tenants/kakuu",
			auth(cookie),
		);
		expect(response.status).toBe(200);
		const result = await json(response);
		expect(result).toMatchObject({
			ownerName: aoyama.name,
			users: expect.any(Array),
		});
		expect(result).not.toHaveProperty("ownerUserId");
	});
	it("keeps own-tenant stop protection after an owner update", async () => {
		const app = makeApp({
			roles: [owner, superAdmin],
			grants: [{ userId: aoyama.id, roleId: superAdmin.id, organizations: [] }],
		});
		const { cookie } = await login(app);
		const updated = await request(app, "/api/admin/tenants/kakuu", {
			method: "PUT",
			...authenticatedBody(cookie, {
				companyName: tenant.companyName,
				ownerUserId: aoyama.id,
			}),
		});
		expect(updated.status).toBe(200);
		const stopped = await request(app, "/api/admin/tenants/kakuu/status", {
			method: "PUT",
			...authenticatedBody(cookie, { status: "stopped" }),
		});
		expect(stopped.status).toBe(409);
		expect((await json(stopped)).error.code).toBe("ownTenant");
	});
	it("rejects stopping the SuperAdmin's own tenant", async () => {
		const app = makeApp({
			roles: [
				{
					id: "role-super-admin",
					tenantId: tenant.id,
					name: "SuperAdmin",
					fixed: "superAdmin",
					permissions: [],
				},
			],
			grants: [
				{ userId: aoyama.id, roleId: "role-super-admin", organizations: [] },
			],
		});
		const { cookie } = await login(app);
		const response = await request(app, "/api/admin/tenants/kakuu/status", {
			method: "PUT",
			...authenticatedBody(cookie, { status: "stopped" }),
		});
		expect(response.status).toBe(409);
		expect((await json(response)).error.code).toBe("ownTenant");
	});
});

describe("tenant settings retention contract", () => {
	it("reads and updates retentionDays without exposing a slug setting", async () => {
		const app = makeApp({ tenants: [{ ...tenant, retentionDays: 30 }] });
		const { cookie } = await login(app);
		const before = await request(
			app,
			"/api/kakuu/settings/tenant",
			auth(cookie),
		);
		expect(before.status).toBe(200);
		const beforeResult = await json(before);
		expect(beforeResult).toMatchObject({
			companyName: "架空商事株式会社",
			retentionDays: 30,
		});
		expect(beforeResult).not.toHaveProperty("slug");
		const updated = await request(app, "/api/kakuu/settings/tenant", {
			method: "PUT",
			...authenticatedBody(cookie, {
				companyName: "架空商事株式会社",
				retentionDays: 90,
			}),
		});
		expect(updated.status).toBe(200);
		const after = await request(
			app,
			"/api/kakuu/settings/tenant",
			auth(cookie),
		);
		expect(await json(after)).toMatchObject({ retentionDays: 90 });
	});
});
