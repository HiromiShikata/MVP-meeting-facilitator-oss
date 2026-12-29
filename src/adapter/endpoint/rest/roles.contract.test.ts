import { describe, expect, it } from "vitest";
import {
	auth,
	authenticatedBody,
	json,
	login,
	makeApp,
	request,
	owner,
	otherTenant,
	aoyama,
	superAdmin,
} from "./testApp";

describe("roles REST contract", () => {
	it.each(["POST", "PUT", "DELETE"])(
		"requires manageRoles for %s",
		async (method) => {
			const app = makeApp({ roles: [], grants: [] });
			const { cookie } = await login(app);
			const path = method === "POST" ? "/api/roles" : "/api/roles/role-owner";
			const response = await request(app, path, {
				method,
				...authenticatedBody(cookie, { name: "閲覧", permissions: [] }),
			});
			expect(response.status).toBe(403);
			expect((await json(response)).error.code).toBe("forbidden");
		},
	);
	it("rejects duplicate role names", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/roles", {
			method: "POST",
			...authenticatedBody(cookie, { name: "Owner", permissions: [] }),
		});
		expect(response.status).toBe(409);
		expect((await json(response)).error.code).toBe("nameTaken");
	});
	it("updates role name and permissions", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const created = await request(app, "/api/roles", {
			method: "POST",
			...authenticatedBody(cookie, { name: "記録閲覧", permissions: [] }),
		});
		const roleId = (await json(created)).role.id;
		const response = await request(app, `/api/roles/${roleId}`, {
			method: "PUT",
			...authenticatedBody(cookie, {
				name: "記録編集",
				permissions: ["manageRoles"],
			}),
		});
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual({ ok: true });
		const reloaded = await request(app, `/api/roles/${roleId}`, auth(cookie));
		const role = (await json(reloaded)).role;
		expect(role.name).toBe("記録編集");
		expect(role.permissions).toEqual(["manageRoles"]);
	});
	it("deletes a role and its grants", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const created = await request(app, "/api/roles", {
			method: "POST",
			...authenticatedBody(cookie, { name: "削除対象", permissions: [] }),
		});
		const roleId = (await json(created)).role.id;
		const response = await request(app, `/api/roles/${roleId}`, {
			method: "DELETE",
			...auth(cookie),
		});
		expect(response.status).toBe(204);
	});
	it.each([owner.id, "role-super-admin"])(
		"rejects fixed role %s edits and deletes",
		async (roleId) => {
			const app = makeApp({
				roles: [
					owner,
					{
						...owner,
						id: "role-super-admin",
						name: "SuperAdmin",
						fixed: "superAdmin",
					},
				],
			});
			const { cookie } = await login(app);
			for (const method of ["PUT", "DELETE"] as const) {
				const response = await request(app, `/api/roles/${roleId}`, {
					method,
					...authenticatedBody(cookie, { name: "変更", permissions: [] }),
				});
				expect(response.status).toBe(403);
				expect((await json(response)).error.code).toBe("fixedRole");
			}
		},
	);
	it("returns notFound for another tenant role", async () => {
		const app = makeApp({
			roles: [
				owner,
				{ ...owner, id: "foreign-role", tenantId: otherTenant.id },
			],
		});
		const { cookie } = await login(app);
		const response = await request(
			app,
			"/api/roles/foreign-role",
			auth(cookie),
		);
		expect(response.status).toBe(404);
		expect((await json(response)).error.code).toBe("notFound");
	});
	it("returns users in role detail", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const result = await json(
			await request(app, `/api/roles/${owner.id}`, auth(cookie)),
		);
		expect(result.users).toEqual(
			expect.arrayContaining([{ id: aoyama.id, name: aoyama.name }]),
		);
	});
	it("returns the member count for every role in the list", async () => {
		const app = makeApp({
			roles: [owner, superAdmin],
			grants: [
				{ userId: aoyama.id, roleId: owner.id, organizations: [] },
				{ userId: aoyama.id, roleId: superAdmin.id, organizations: [] },
			],
		});
		const { cookie } = await login(app);
		const result = await json(await request(app, "/api/roles", auth(cookie)));
		expect(result.roles).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					id: owner.id,
					name: "Owner",
					memberCount: 1,
				}),
				expect.objectContaining({
					id: superAdmin.id,
					name: "SuperAdmin",
					memberCount: 1,
				}),
			]),
		);
	});
});
