import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createPaidSaasHarness,
	START_ISO,
	type PaidSaasHarness,
} from "./paidSaasSqlHarness";

const MEMBER_EMAIL = "member@example.com";
const MEMBER_PASSWORD = "a-member-password-1";
const HOUR_MS = 60 * 60 * 1000;

type AuditRow = {
	tenant_id: string;
	user_id: string | null;
	action: string;
	target_type: string;
};

describe("accepting an invitation writes one invitationAccept audit row", () => {
	let h: PaidSaasHarness;
	let cookie: string;
	let tenantId: string;

	beforeEach(async () => {
		h = createPaidSaasHarness();
		h.start();
		const owner = await h.signUpOwner();
		cookie = owner.cookie;
		tenantId = owner.tenantId;
		await h.call("POST", "/api/billing/checkout", {
			cookie,
			body: { planId: "standard" },
		});
		const [sessionId] = h.checkoutSessionIds();
		if (!sessionId) throw new Error("no checkout session");
		h.payCheckout(sessionId);
		await h.completedEvent(tenantId, "evt_checkout_1", "sub_1");
	});

	afterEach(() => h.stop());

	const invite = async (expiresInHours: number) => {
		const response = await h.call("POST", "/api/users", {
			cookie,
			body: { email: MEMBER_EMAIL, name: "Member Example", expiresInHours },
		});
		expect(response.status).toBe(201);
		return ((await response.json()) as { invitationToken: string })
			.invitationToken;
	};

	const accept = (invitationToken: string) =>
		h.call("POST", "/api/invitations/accept", {
			body: { invitationToken, password: MEMBER_PASSWORD },
		});

	const invitationAcceptRows = () =>
		h.query<AuditRow>(
			"SELECT tenant_id, user_id, action, target_type FROM tenant_audit_logs WHERE action = ?",
			"invitationAccept",
		);

	it("records the accepting user as the actor for the invitation's tenant", async () => {
		const token = await invite(24);
		const response = await accept(token);
		expect(response.status).toBe(201);
		const { userId } = (await response.json()) as { userId: string };
		expect(invitationAcceptRows()).toEqual([
			{
				tenant_id: tenantId,
				user_id: userId,
				action: "invitationAccept",
				target_type: "invitation",
			},
		]);
	});

	it("writes no row when the invitation has expired", async () => {
		const token = await invite(1);
		vi.setSystemTime(new Date(Date.parse(START_ISO) + 2 * HOUR_MS));
		const response = await accept(token);
		expect(response.status).toBeGreaterThanOrEqual(400);
		expect(invitationAcceptRows()).toEqual([]);
	});

	it("writes no second row when the invitation was already used", async () => {
		const token = await invite(24);
		expect((await accept(token)).status).toBe(201);
		expect(invitationAcceptRows()).toHaveLength(1);
		const second = await accept(token);
		expect(second.status).toBeGreaterThanOrEqual(400);
		expect(invitationAcceptRows()).toHaveLength(1);
	});

	it("writes no row when the token is unknown", async () => {
		await invite(24);
		const response = await accept("unknown-invitation-token");
		expect(response.status).toBeGreaterThanOrEqual(400);
		expect(invitationAcceptRows()).toEqual([]);
	});
});
