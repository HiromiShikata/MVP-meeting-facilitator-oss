import { describe, expect, it } from "vitest";
import {
	auth,
	authenticatedBody,
	json,
	login,
	makeApp,
	otherTenant,
	password,
	request,
	aoyama,
	tenant,
} from "./testApp";

describe("auth REST contract", () => {
	it("reports whether Google login is configured without exposing credentials", async () => {
		const disabled = await request(makeApp(), "/api/auth/config");
		expect(disabled.status).toBe(200);
		expect(await json(disabled)).toEqual({
			googleLogin: false,
			paidSignUpEnabled: false,
		});
		const partial = await request(
			makeApp(
				{},
				{
					googleOAuth: {
						clientId: "google-client-id",
						clientSecret: "",
						identityRepository: {},
					},
				},
			),
			"/api/auth/config",
		);
		expect(await json(partial)).toEqual({
			googleLogin: false,
			paidSignUpEnabled: false,
		});

		const configured = await request(
			makeApp(
				{},
				{
					googleOAuth: {
						clientId: "google-client-id",
						clientSecret: "google-client-secret",
						identityRepository: {},
					},
				},
			),
			"/api/auth/config",
		);
		expect(configured.status).toBe(200);
		expect(await json(configured)).toEqual({
			googleLogin: true,
			paidSignUpEnabled: false,
		});
	});

	it("starts Google login with a PKCE challenge and protected state cookies", async () => {
		const app = makeApp(
			{},
			{
				googleOAuth: {
					clientId: "google-client-id",
					clientSecret: "google-client-secret",
					identityRepository: {},
				},
			},
		);
		const response = await request(app, "/api/auth/google");
		expect(response.status).toBe(302);
		const location = new URL(response.headers.get("location") ?? "");
		expect(location.origin).toBe("https://accounts.google.com");
		expect(location.pathname).toBe("/o/oauth2/v2/auth");
		expect(location.searchParams.get("client_id")).toBe("google-client-id");
		expect(location.searchParams.get("redirect_uri")).toBe(
			"http://localhost/api/auth/google/callback",
		);
		expect(location.searchParams.get("response_type")).toBe("code");
		expect(location.searchParams.get("scope")).toBe("openid email");
		expect(location.searchParams.get("code_challenge_method")).toBe("S256");
		expect(location.searchParams.get("state")).toMatch(/^[A-Za-z0-9_-]+$/);
		expect(location.searchParams.get("code_challenge")).toMatch(
			/^[A-Za-z0-9_-]+$/,
		);
		const cookies = response.headers.get("set-cookie") ?? "";
		expect(cookies).toContain("HttpOnly");
		expect(cookies).toContain("Secure");
		expect(cookies).toContain("SameSite=Lax");
		expect(cookies).toContain("Max-Age=");
		expect(cookies).toContain("Path=/");
	});

	it("returns 404 for Google login when OAuth is not configured", async () => {
		const response = await request(makeApp(), "/api/auth/google");
		expect(response.status).toBe(404);
	});

	it("uses an injected Google identity and redirects to the authenticated user's tenant", async () => {
		const identityRepository = {
			exchangeCode: async () => ({
				email: aoyama.email,
				emailVerified: true,
			}),
		};
		const app = makeApp(
			{},
			{
				googleOAuth: {
					clientId: "google-client-id",
					clientSecret: "google-client-secret",
					identityRepository,
				},
			},
		);
		const start = await request(app, "/api/auth/google");
		expect(start.status).toBe(302);
		const state = new URL(start.headers.get("location") ?? "").searchParams.get(
			"state",
		);
		const callback = await request(
			app,
			`/api/auth/google/callback?code=authorization-code&state=${state}`,
			{ headers: { cookie: start.headers.get("set-cookie") ?? "" } },
		);
		expect(callback.status).toBe(302);
		expect(callback.headers.get("location")).toBe(
			"http://localhost/kakuu/meetings?q=&status=&organization=",
		);
		expect(callback.headers.get("set-cookie")).toContain(
			"facilitator_session=",
		);
	});

	it("rejects Google callback when state does not match", async () => {
		const app = makeApp(
			{},
			{
				googleOAuth: {
					clientId: "google-client-id",
					clientSecret: "google-client-secret",
					identityRepository: {
						exchangeCode: async () => ({
							email: aoyama.email,
							emailVerified: true,
						}),
					},
				},
			},
		);
		const start = await request(app, "/api/auth/google");
		expect(start.status).toBe(302);
		const callback = await request(
			app,
			"/api/auth/google/callback?code=authorization-code&state=different-state",
			{ headers: { cookie: start.headers.get("set-cookie") ?? "" } },
		);
		expect(callback.status).toBe(302);
		expect(callback.headers.get("location")).toBe("/login?error=google");
	});

	it("rejects Google callback when the identity email is not verified", async () => {
		const app = makeApp(
			{},
			{
				googleOAuth: {
					clientId: "google-client-id",
					clientSecret: "google-client-secret",
					identityRepository: {
						exchangeCode: async () => ({
							email: aoyama.email,
							emailVerified: false,
						}),
					},
				},
			},
		);
		const start = await request(app, "/api/auth/google");
		expect(start.status).toBe(302);
		const state = new URL(start.headers.get("location") ?? "").searchParams.get(
			"state",
		);
		const callback = await request(
			app,
			`/api/auth/google/callback?code=authorization-code&state=${state}`,
			{ headers: { cookie: start.headers.get("set-cookie") ?? "" } },
		);
		expect(callback.status).toBe(302);
		expect(callback.headers.get("location")).toBe("/login?error=google");
	});

	it.each([
		["unknown email", "unknown@example.com", "active"],
		["invited user", "invited@example.com", "invited"],
		["suspended user", "suspended@example.com", "suspended"],
	])(
		"rejects Google callback when identity is %s",
		async (_label, email, status) => {
			const app = makeApp(
				{
					users:
						status === "active"
							? [aoyama]
							: [
									{
										...aoyama,
										id: `user-${status}`,
										email,
										status: status as "invited" | "suspended",
									},
								],
				},
				{
					googleOAuth: {
						clientId: "google-client-id",
						clientSecret: "google-client-secret",
						identityRepository: {
							exchangeCode: async () => ({
								email,
								emailVerified: true,
							}),
						},
					},
				},
			);
			const start = await request(app, "/api/auth/google");
			expect(start.status).toBe(302);
			const state = new URL(
				start.headers.get("location") ?? "https://invalid.local",
			).searchParams.get("state");
			const callback = await request(
				app,
				`/api/auth/google/callback?code=authorization-code&state=${state}`,
				{ headers: { cookie: start.headers.get("set-cookie") ?? "" } },
			);
			expect(callback.status).toBe(302);
			expect(callback.headers.get("location")).toBe("/login?error=google");
		},
	);

	it("identifies each tenant from the user's email", async () => {
		const kakuuWsTenant = { ...otherTenant, slug: "kakuu-ws" };
		const shiraishi = {
			...aoyama,
			id: "user-shiraishi-ws",
			name: "白石美咲",
			email: "shiraishi.misaki@kakuu.example",
			tenantId: kakuuWsTenant.id,
			organizationIds: [],
		};
		const app = makeApp({
			users: [aoyama, shiraishi],
			tenants: [tenant, kakuuWsTenant],
		});
		const shiraishiSession = await login(app, shiraishi.email);
		expect(shiraishiSession.response.status).toBe(200);
		const shiraishiMe = await request(
			app,
			"/api/me",
			auth(shiraishiSession.cookie),
		);
		expect((await json(shiraishiMe)).tenantSlug).toBe("kakuu-ws");
		const aoyamaSession = await login(app, aoyama.email);
		const aoyamaMe = await request(app, "/api/me", auth(aoyamaSession.cookie));
		expect((await json(aoyamaMe)).tenantSlug).toBe("kakuu");
	});
	it("rejects me without cookie", async () => {
		const response = await request(makeApp(), "/api/me");
		expect(response.status).toBe(401);
		expect(await json(response)).toEqual({
			error: { code: "invalidCredentials" },
		});
	});
	it("rejects me after logout", async () => {
		const app = makeApp();
		const session = await login(app);
		await request(app, "/api/logout", {
			method: "POST",
			...auth(session.cookie),
		});
		const response = await request(app, "/api/me", auth(session.cookie));
		expect(response.status).toBe(401);
		expect(await json(response)).toEqual({
			error: { code: "invalidCredentials" },
		});
	});
	it("rejects a suspended user's session", async () => {
		const app = makeApp({ users: [{ ...aoyama, status: "suspended" }] });
		const session = await login(app);
		expect(session.response.status).toBe(401);
		expect(await json(session.response)).toEqual({
			error: { code: "invalidCredentials" },
		});
	});
	it("rejects a session when its tenant is stopped", async () => {
		const app = makeApp({ tenants: [{ ...tenant, status: "stopped" }] });
		const session = await login(app);
		expect(session.response.status).toBe(401);
		expect(await json(session.response)).toEqual({
			error: { code: "invalidCredentials" },
		});
	});
	it("updates name and email with PUT me", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/me", {
			method: "PUT",
			...authenticatedBody(cookie, {
				name: "青山花子 更新",
				email: "aoyama.updated@kakuu.example",
			}),
		});
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual({ ok: true });
	});
	it("rejects a short password", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const response = await request(app, "/api/me", {
			method: "PUT",
			...authenticatedBody(cookie, {
				name: aoyama.name,
				email: aoyama.email,
				password: "short",
			}),
		});
		expect(response.status).toBe(422);
		expect(await json(response)).toEqual({
			error: { code: "passwordTooShort" },
		});
	});
	it("rejects a taken email", async () => {
		const app = makeApp({
			users: [
				aoyama,
				{
					...aoyama,
					id: "user-shiraishi",
					name: "白石美咲",
					email: "shiraishi.misaki@kakuu.example",
				},
			],
		});
		const { cookie } = await login(app);
		const response = await request(app, "/api/me", {
			method: "PUT",
			...authenticatedBody(cookie, {
				name: aoyama.name,
				email: "shiraishi.misaki@kakuu.example",
			}),
		});
		expect(response.status).toBe(409);
		expect(await json(response)).toEqual({ error: { code: "emailTaken" } });
	});
	it("invalidates the other session when changing password", async () => {
		const app = makeApp();
		const first = await login(app);
		const second = await login(app);
		const changed = await request(app, "/api/me", {
			method: "PUT",
			...authenticatedBody(first.cookie, {
				name: aoyama.name,
				email: aoyama.email,
				currentPassword: password,
				password: `${password}-new`,
			}),
		});
		expect(changed.status).toBe(200);
		const old = await request(app, "/api/me", auth(second.cookie));
		expect(old.status).toBe(401);
		const fresh = await login(app, aoyama.email, `${password}-new`);
		expect(fresh.response.status).toBe(200);
	});
	it("requires the current password before changing it", async () => {
		const app = makeApp();
		const first = await login(app);
		const changed = await request(app, "/api/me", {
			method: "PUT",
			...authenticatedBody(first.cookie, {
				password: `${password}-new`,
			}),
		});
		expect(changed.status).toBe(401);
		const stillWorks = await login(app, aoyama.email, password);
		expect(stillWorks.response.status).toBe(200);
	});
	it("invalidates other sessions when each request builds its own app", async () => {
		const app = makeApp({}, { perRequest: true });
		const first = await login(app);
		const second = await login(app);
		const changed = await request(app, "/api/me", {
			method: "PUT",
			...authenticatedBody(first.cookie, {
				name: aoyama.name,
				email: aoyama.email,
				currentPassword: password,
				password: `${password}-new`,
			}),
		});
		expect(changed.status).toBe(200);
		const old = await request(app, "/api/me", auth(second.cookie));
		expect(old.status).toBe(401);
		const current = await request(app, "/api/me", auth(first.cookie));
		expect(current.status).toBe(200);
	});
});
