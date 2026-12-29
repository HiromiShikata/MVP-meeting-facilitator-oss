import { describe, expect, it } from "vitest";
import {
	authenticatedBody,
	body,
	json,
	login,
	makeApp,
	request,
} from "./testApp";

describe("invitations REST contract", () => {
	it("returns name, email and tenantName", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const created = await request(app, "/api/users", {
			method: "POST",
			...authenticatedBody(cookie, {
				name: "白石美咲",
				email: "shiraishi.misaki@kakuu.example",
				organizationIds: [],
				grants: [],
			}),
		});
		const path = (await json(created)).invitationPath;
		const response = await request(
			app,
			`/api/invitations/${path.split("/").pop()}`,
		);
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual(
			expect.objectContaining({
				name: "白石美咲",
				email: "shiraishi.misaki@kakuu.example",
				tenantName: "架空商事株式会社",
			}),
		);
	});
	it.each(["unknown", "expired", "used"])("rejects %s token", async (kind) => {
		const app = makeApp();
		const response = await request(app, `/api/invitations/${kind}`);
		expect(response.status).toBe(404);
		expect((await json(response)).error.code).toBe("invalidInvitation");
	});
	it("accepts then permits login and rejects a second accept", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const created = await request(app, "/api/users", {
			method: "POST",
			...authenticatedBody(cookie, {
				name: "白石美咲",
				email: "shiraishi.misaki@kakuu.example",
				organizationIds: [],
				grants: [],
			}),
		});
		const token = (await json(created)).invitationPath.split("/").pop();
		const accepted = await request(app, "/api/invitations/accept", {
			method: "POST",
			...body({ invitationToken: token, password: "InvitationPassword-2026" }),
		});
		expect(accepted.status).toBe(201);
		expect(
			(
				await login(
					app,
					"shiraishi.misaki@kakuu.example",
					"InvitationPassword-2026",
				)
			).response.status,
		).toBe(200);
		const second = await request(app, "/api/invitations/accept", {
			method: "POST",
			...body({ invitationToken: token, password: "InvitationPassword-2026" }),
		});
		expect(second.status).toBe(409);
	});
	it("rejects an invitation password shorter than eight characters", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const created = await request(app, "/api/users", {
			method: "POST",
			...authenticatedBody(cookie, {
				name: "白石美咲",
				email: "shiraishi.misaki@kakuu.example",
				organizationIds: [],
				grants: [],
			}),
		});
		const token = (await json(created)).invitationPath.split("/").pop();
		const response = await request(app, "/api/invitations/accept", {
			method: "POST",
			...body({ invitationToken: token, password: "short" }),
		});
		expect(response.status).toBe(422);
		expect((await json(response)).error.code).toBe("passwordTooShort");
	});
});
