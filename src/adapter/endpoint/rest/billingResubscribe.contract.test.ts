import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createPaidSaasHarness,
	DAY_MS,
	START_ISO,
	type PaidSaasHarness,
} from "./paidSaasSqlHarness";

const CHECKOUT_URL_PREFIX = "https://checkout.stripe.example.com/";
const START_MS = Date.parse(START_ISO);
const PERIOD_END_SECONDS = START_MS / 1000 + 30 * 24 * 60 * 60;

type ContractRow = { status: string; deletionScheduledAtIso: string | null };

describe("re-subscription within 90 days after the contract ended", () => {
	let h: PaidSaasHarness;
	let cookie: string;
	let tenantId: string;

	beforeEach(async () => {
		h = createPaidSaasHarness();
		h.start();
		const owner = await h.signUpOwner();
		cookie = owner.cookie;
		tenantId = owner.tenantId;
		const first = await h.call("POST", "/api/billing/checkout", {
			cookie,
			body: { planId: "standard" },
		});
		expect(first.status).toBe(200);
		const [firstSessionId] = h.checkoutSessionIds();
		if (!firstSessionId) throw new Error("no first checkout session");
		h.payCheckout(firstSessionId);
		expect(
			(await h.completedEvent(tenantId, "evt_checkout_1", "sub_1")).status,
		).toBe(200);

		vi.setSystemTime(new Date(START_MS + DAY_MS));
		expect(
			(
				await h.deletedEvent(
					tenantId,
					"evt_deleted_1",
					"sub_1",
					PERIOD_END_SECONDS,
				)
			).status,
		).toBe(200);
		vi.setSystemTime(new Date(START_MS + 2 * DAY_MS));
		cookie = await h.loginOwner();
	});

	afterEach(() => h.stop());

	const contractRow = () =>
		h.query<ContractRow>(
			"SELECT status, deletion_scheduled_at_iso AS deletionScheduledAtIso FROM tenant_contracts WHERE tenant_id = ?",
			tenantId,
		)[0];

	const checkout = async () => {
		const response = await h.call("POST", "/api/billing/checkout", {
			cookie,
			body: { planId: "standard" },
		});
		return { status: response.status, body: await response.json() };
	};

	it("answers 200 with a checkout URL although the earlier purchase is stored as complete", async () => {
		expect(contractRow()?.status).toBe("ended");
		expect(await checkout()).toEqual({
			status: 200,
			body: { url: expect.stringContaining(CHECKOUT_URL_PREFIX) },
		});
	});

	it("activates the contract and cancels the planned deletion after the new payment's webhook", async () => {
		const next = await checkout();
		expect(next.status).toBe(200);
		const [, nextSessionId] = h.checkoutSessionIds();
		if (!nextSessionId) throw new Error("no new checkout session");
		h.payCheckout(nextSessionId);
		expect(
			(await h.completedEvent(tenantId, "evt_checkout_2", "sub_2")).status,
		).toBe(200);
		expect(contractRow()).toEqual({
			status: "active",
			deletionScheduledAtIso: null,
		});
		expect((await h.call("GET", "/api/meetings", { cookie })).status).toBe(200);
	});
});

describe("checkout protections that stay in place", () => {
	let h: PaidSaasHarness;
	let cookie: string;

	beforeEach(async () => {
		h = createPaidSaasHarness();
		h.start();
		cookie = (await h.signUpOwner()).cookie;
	});

	afterEach(() => h.stop());

	const checkout = async () => {
		const response = await h.call("POST", "/api/billing/checkout", {
			cookie,
			body: { planId: "standard" },
		});
		return { status: response.status, body: await response.json() };
	};

	it("gives two checkouts while one is open the same URL and creates one Stripe session", async () => {
		const first = await checkout();
		const second = await checkout();
		expect(first.status).toBe(200);
		expect(second).toEqual(first);
		expect(
			h.stripeRequests.filter(
				(request) =>
					request.method === "POST" && request.path === "/v1/checkout/sessions",
			),
		).toHaveLength(1);
	});

	it("refuses a second checkout while a completed payment of this purchase awaits its webhook", async () => {
		expect((await checkout()).status).toBe(200);
		const [sessionId] = h.checkoutSessionIds();
		if (!sessionId) throw new Error("no checkout session");
		h.payCheckout(sessionId);
		expect(await checkout()).toEqual({
			status: 409,
			body: { error: { code: "checkoutPaymentConfirming" } },
		});
		expect(h.checkoutSessionIds()).toHaveLength(1);
	});
});
