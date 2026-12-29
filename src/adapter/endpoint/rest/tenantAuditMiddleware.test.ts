import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
	createTenantAuditLogMiddleware,
	tenantAuditActionFor,
} from "./tenantAuditMiddleware";

const knownMutations: Array<{
	method: string;
	routePath: string;
	action: string;
	targetType: string;
}> = [
	{
		method: "PUT",
		routePath: "/api/me",
		action: "profileUpdate",
		targetType: "user",
	},
	{
		method: "POST",
		routePath: "/api/users",
		action: "userCreate",
		targetType: "user",
	},
	{
		method: "POST",
		routePath: "/api/users/csv",
		action: "userImport",
		targetType: "user",
	},
	{
		method: "PUT",
		routePath: "/api/users/:id",
		action: "userUpdate",
		targetType: "user",
	},
	{
		method: "PUT",
		routePath: "/api/users/:id/status",
		action: "userStatusUpdate",
		targetType: "user",
	},
	{
		method: "PUT",
		routePath: "/api/users/:id/grants",
		action: "userGrantsUpdate",
		targetType: "user",
	},
	{
		method: "POST",
		routePath: "/api/organizations/csv",
		action: "organizationImport",
		targetType: "organization",
	},
	{
		method: "POST",
		routePath: "/api/roles",
		action: "roleCreate",
		targetType: "role",
	},
	{
		method: "PUT",
		routePath: "/api/roles/:id",
		action: "roleUpdate",
		targetType: "role",
	},
	{
		method: "DELETE",
		routePath: "/api/roles/:id",
		action: "roleDelete",
		targetType: "role",
	},
	{
		method: "POST",
		routePath: "/api/invitations/accept",
		action: "invitationAccept",
		targetType: "invitation",
	},
	{
		method: "PUT",
		routePath: "/api/tenant",
		action: "tenantSettingsUpdate",
		targetType: "tenant",
	},
	{
		method: "PUT",
		routePath: "/api/:tenantSlug/settings/tenant",
		action: "tenantSettingsUpdate",
		targetType: "tenant",
	},
	{
		method: "PUT",
		routePath: "/api/meetings/:id/facilitator",
		action: "meetingFacilitatorUpdate",
		targetType: "meeting",
	},
	{
		method: "PUT",
		routePath: "/api/meetings/:id/minutes",
		action: "meetingMinutesUpdate",
		targetType: "meeting",
	},
	{
		method: "POST",
		routePath: "/api/meetings/:id/minutes/draft",
		action: "meetingMinutesDraftGenerate",
		targetType: "meeting",
	},
	{
		method: "DELETE",
		routePath: "/api/meetings/:id/records",
		action: "meetingRecordsDelete",
		targetType: "meeting",
	},
	{
		method: "POST",
		routePath: "/api/facilitators",
		action: "facilitatorCreate",
		targetType: "facilitator",
	},
	{
		method: "PUT",
		routePath: "/api/facilitators/:id",
		action: "facilitatorUpdate",
		targetType: "facilitator",
	},
	{
		method: "PUT",
		routePath: "/api/facilitators/:id/images/:kind",
		action: "facilitatorImageUpdate",
		targetType: "facilitator",
	},
	{
		method: "POST",
		routePath: "/api/facilitators/:id/voice-preview",
		action: "facilitatorVoicePreviewCreate",
		targetType: "facilitator",
	},
	{
		method: "POST",
		routePath: "/api/logout",
		action: "logout",
		targetType: "session",
	},
	{
		method: "POST",
		routePath: "/api/tenant/data-exports",
		action: "dataExportRequest",
		targetType: "dataExport",
	},
];

type Recorded = {
	action: string;
	targetType: string;
	targetId: string | null;
	userId: string;
	tenantId: string;
	clientIp: string | null;
};

const setup = (options: { authenticated: boolean }) => {
	const recorded: Recorded[] = [];
	const unmapped: Array<{ method: string; routePath: string }> = [];
	const app = new Hono();
	app.use(
		"*",
		createTenantAuditLogMiddleware({
			authenticate: async () =>
				options.authenticated ? { userId: "u-1", tenantId: "tenant-a" } : null,
			recordAudit: async (input) => {
				recorded.push(input);
			},
			reportUnmappedMutation: async (input) => {
				unmapped.push(input);
			},
		}),
	);
	return { app, recorded, unmapped };
};

describe("tenantAuditActionFor", () => {
	it.each(knownMutations)(
		"maps $method $routePath to $action",
		({ method, routePath, action, targetType }) => {
			expect(tenantAuditActionFor(method, routePath)).toEqual({
				action,
				targetType,
			});
		},
	);

	it("maps no read request and no unknown route", () => {
		expect(tenantAuditActionFor("GET", "/api/users")).toBeNull();
		expect(tenantAuditActionFor("POST", "/api/unknown")).toBeNull();
	});
});

describe("createTenantAuditLogMiddleware", () => {
	it("records a successful mapped change with the route parameter as the target", async () => {
		const { app, recorded, unmapped } = setup({ authenticated: true });
		app.put("/api/users/:id", (c) => c.json({ ok: true }));
		const response = await app.request("/api/users/u-7", {
			method: "PUT",
			headers: { "cf-connecting-ip": "203.0.113.7" },
		});
		expect(response.status).toBe(200);
		expect(recorded).toEqual([
			{
				action: "userUpdate",
				targetType: "user",
				targetId: "u-7",
				userId: "u-1",
				tenantId: "tenant-a",
				clientIp: "203.0.113.7",
			},
		]);
		expect(unmapped).toEqual([]);
	});

	it("records no change that failed", async () => {
		const { app, recorded } = setup({ authenticated: true });
		app.post("/api/users", (c) =>
			c.json({ error: { code: "forbidden" } }, 403),
		);
		await app.request("/api/users", { method: "POST" });
		expect(recorded).toEqual([]);
	});

	it("records nothing for reads and for unauthenticated requests", async () => {
		const anonymous = setup({ authenticated: false });
		anonymous.app.post("/api/users", (c) => c.json({ ok: true }, 201));
		await anonymous.app.request("/api/users", { method: "POST" });
		expect(anonymous.recorded).toEqual([]);
		expect(anonymous.unmapped).toEqual([]);

		const reader = setup({ authenticated: true });
		reader.app.get("/api/users", (c) => c.json([]));
		await reader.app.request("/api/users");
		expect(reader.recorded).toEqual([]);
	});

	it("reports a successful change whose route has no mapping instead of recording it", async () => {
		const { app, recorded, unmapped } = setup({ authenticated: true });
		app.post("/api/brand-new", (c) => c.json({ ok: true }, 201));
		await app.request("/api/brand-new", { method: "POST" });
		expect(recorded).toEqual([]);
		expect(unmapped).toEqual([{ method: "POST", routePath: "/api/brand-new" }]);
	});
});
