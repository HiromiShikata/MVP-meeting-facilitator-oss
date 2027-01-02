import { describe, expect, it } from "vitest";
import {
	auth,
	authenticatedBody,
	development,
	shiraishi,
	json,
	login,
	makeApp,
	owner,
	request,
	root,
	aoyama,
} from "./testApp";

const upperCase = (email: string) => email.toUpperCase();

describe("email addresses match regardless of letter case", () => {
	it("signs in with the registered address typed in upper case", async () => {
		const app = makeApp({
			users: [aoyama, shiraishi],
			roles: [owner],
			grants: [
				{
					userId: aoyama.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			],
		});
		const { response } = await login(app, upperCase(shiraishi.email));
		expect(response.status).toBe(200);
	});

	it("refuses an invitation to an address already registered in another letter case", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/users", {
			method: "POST",
			...authenticatedBody(cookie, {
				name: "重複",
				email: upperCase(aoyama.email),
				organizationIds: [],
			}),
		});
		expect(response.status).toBe(409);
		expect((await json(response)).error.code).toBe("emailTaken");
	});

	it("updates the existing account when a CSV row carries its address in upper case", async () => {
		const app = makeApp({
			users: [aoyama, shiraishi],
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
		const response = await request(app, "/api/users/csv", {
			method: "POST",
			headers: { cookie, "content-type": "text/csv" },
			body: `氏名,メール,所属の組織名,ロール名,見られる組織名\n${shiraishi.name},${upperCase(shiraishi.email)},${development.name},Owner,`,
		});
		expect(response.status).toBe(201);
		const result = await json(response);
		expect(result).toMatchObject({ createdCount: 0, updatedCount: 1 });
		const list = await request(app, "/api/users", auth(cookie));
		expect((await json(list)).total).toBe(2);
	});
});
