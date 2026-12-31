import { describe, expect, it } from "vitest";
import { StripePaymentGateway } from "./StripePaymentGateway";

type Captured = {
	url: string;
	method: string;
	headers: Record<string, string>;
	body: string;
};

const fakeFetch = (status: number, json: unknown, captured: Captured[]) =>
	(async (input: string | URL | Request, init?: RequestInit) => {
		captured.push({
			url: String(input),
			method: init?.method ?? "GET",
			headers: init?.headers as Record<string, string>,
			body: String(init?.body),
		});
		return new Response(JSON.stringify(json), {
			status,
			headers: { "content-type": "application/json" },
		});
	}) as typeof fetch;

describe("StripePaymentGateway", () => {
	it("applies the tax rate to the subscription checkout parameters", async () => {
		const captured: Captured[] = [];
		const gateway = new StripePaymentGateway({
			fetch: fakeFetch(
				200,
				{ id: "cs_tax", url: "https://checkout.stripe.com/c/pay/cs_tax" },
				captured,
			),
			secretKey: "sk_test_value",
			taxRateId: "txr_unit",
		} as ConstructorParameters<typeof StripePaymentGateway>[0]);

		await gateway.createCheckoutSession({
			tenantId: "tenant-a",
			productKey: "meeting-facilitator",
			priceId: "price_small",
			successUrl: "https://example.test/billing?done=1",
			cancelUrl: "https://example.test/billing",
			idempotencyKey: "checkout-tax-1",
		});

		const body = new URLSearchParams(captured[0]?.body);
		expect(body.get("mode")).toBe("subscription");
		expect(body.get("subscription_data[default_tax_rates][0]")).toBe(
			"txr_unit",
		);
		expect(body.get("line_items[0][price]")).toBe("price_small");
		expect(body.get("line_items[0][quantity]")).toBe("1");
	});

	it("creates a card-only subscription Checkout Session for the tenant with the idempotency key", async () => {
		const captured: Captured[] = [];
		const gateway = new StripePaymentGateway({
			fetch: fakeFetch(
				200,
				{ id: "cs_1", url: "https://checkout.stripe.com/c/pay/cs_1" },
				captured,
			),
			secretKey: "sk_test_value",
		});
		expect(
			await gateway.createCheckoutSession({
				tenantId: "tenant-a",
				productKey: "meeting-facilitator",
				priceId: "price_small",
				successUrl: "https://example.test/billing?done=1",
				cancelUrl: "https://example.test/billing",
				idempotencyKey: "checkout-1",
			}),
		).toEqual({ id: "cs_1", url: "https://checkout.stripe.com/c/pay/cs_1" });
		expect(captured).toHaveLength(1);
		const [request] = captured;
		expect(request?.url).toBe("https://api.stripe.com/v1/checkout/sessions");
		expect(request?.method).toBe("POST");
		expect(request?.headers.Authorization).toBe("Bearer sk_test_value");
		expect(request?.headers["Idempotency-Key"]).toBe("checkout-1");
		const body = new URLSearchParams(request?.body);
		expect(body.get("mode")).toBe("subscription");
		expect(body.get("client_reference_id")).toBe("tenant-a");
		expect(body.get("allowed_payment_method_types[0]")).toBe("card");
		expect(body.has("payment_method_types[0]")).toBe(false);
		expect(body.get("line_items[0][price]")).toBe("price_small");
		expect(body.get("line_items[0][quantity]")).toBe("1");
		expect(body.get("success_url")).toBe("https://example.test/billing?done=1");
		expect(body.get("cancel_url")).toBe("https://example.test/billing");
	});

	it("keeps Checkout in JPY and uses Japanese for the payment page", async () => {
		const captured: Captured[] = [];
		const gateway = new StripePaymentGateway({
			fetch: fakeFetch(
				200,
				{ id: "cs_jpy", url: "https://checkout.stripe.com/c/pay/cs_jpy" },
				captured,
			),
			secretKey: "sk_test_value",
		});

		await gateway.createCheckoutSession({
			tenantId: "tenant-a",
			productKey: "meeting-facilitator",
			priceId: "price_small",
			successUrl: "https://example.test/billing?done=1",
			cancelUrl: "https://example.test/billing",
			idempotencyKey: "checkout-jpy-ja-1",
		});

		const body = new URLSearchParams(captured[0]?.body);
		expect(body.get("adaptive_pricing[enabled]")).toBe("false");
		expect(body.get("locale")).toBe("ja");
	});

	it.each([
		["cancel at period end", true, "true"],
		["withdraw the cancellation", false, "false"],
	])(
		"sets cancel_at_period_end to %s",
		async (_label, cancelAtPeriodEnd, expected) => {
			const captured: Captured[] = [];
			const gateway = new StripePaymentGateway({
				fetch: fakeFetch(200, { id: "sub_a" }, captured),
				secretKey: "sk_test_value",
			});
			await gateway.setSubscriptionCancelAtPeriodEnd({
				subscriptionId: "sub_a",
				cancelAtPeriodEnd,
				idempotencyKey: "cancel-1",
			});
			const [request] = captured;
			expect(request?.url).toBe(
				"https://api.stripe.com/v1/subscriptions/sub_a",
			);
			expect(request?.method).toBe("POST");
			expect(
				new URLSearchParams(request?.body).get("cancel_at_period_end"),
			).toBe(expected);
			expect(request?.headers["Idempotency-Key"]).toBe("cancel-1");
		},
	);

	it("sends the product and tenant as metadata of the session and of its subscription", async () => {
		const captured: Captured[] = [];
		const gateway = new StripePaymentGateway({
			fetch: fakeFetch(
				200,
				{ id: "cs_1", url: "https://checkout.stripe.com/c/pay/cs_1" },
				captured,
			),
			secretKey: "sk_test_value",
		});
		await gateway.createCheckoutSession({
			tenantId: "tenant-a",
			productKey: "meeting-facilitator",
			priceId: "price_small",
			successUrl: "https://example.test/billing?done=1",
			cancelUrl: "https://example.test/billing",
			idempotencyKey: "checkout-1",
		});
		const body = new URLSearchParams(captured[0]?.body);
		expect(body.get("metadata[product]")).toBe("meeting-facilitator");
		expect(body.get("metadata[tenant_id]")).toBe("tenant-a");
		expect(body.get("subscription_data[metadata][product]")).toBe(
			"meeting-facilitator",
		);
		expect(body.get("subscription_data[metadata][tenant_id]")).toBe("tenant-a");
	});

	it("pins the Stripe API version on every request", async () => {
		const captured: Captured[] = [];
		const gateway = new StripePaymentGateway({
			fetch: fakeFetch(
				200,
				{
					id: "cs_1",
					status: "open",
					url: "https://checkout.stripe.com/c/pay/cs_1",
				},
				captured,
			),
			secretKey: "sk_test_value",
		});
		await gateway.createCheckoutSession({
			tenantId: "tenant-a",
			productKey: "meeting-facilitator",
			priceId: "price_small",
			successUrl: "https://example.test/billing?done=1",
			cancelUrl: "https://example.test/billing",
			idempotencyKey: "checkout-1",
		});
		await gateway.retrieveCheckoutSession("cs_1");
		await gateway.cancelSubscription({
			subscriptionId: "sub_1",
			idempotencyKey: "cancel-1",
		});
		expect(
			captured.map((request) => request.headers["Stripe-Version"]),
		).toEqual(["2026-12-16.endive", "2026-12-16.endive", "2026-12-16.endive"]);
	});

	it("retrieves a checkout session's status and URL with a GET", async () => {
		const captured: Captured[] = [];
		const gateway = new StripePaymentGateway({
			fetch: fakeFetch(
				200,
				{
					id: "cs_1",
					status: "complete",
					url: "https://checkout.stripe.com/c/pay/cs_1",
				},
				captured,
			),
			secretKey: "sk_test_value",
		});
		expect(await gateway.retrieveCheckoutSession("cs_1")).toEqual({
			id: "cs_1",
			status: "complete",
			url: "https://checkout.stripe.com/c/pay/cs_1",
		});
		expect(captured[0]?.url).toBe(
			"https://api.stripe.com/v1/checkout/sessions/cs_1",
		);
		expect(captured[0]?.method).toBe("GET");
	});

	it("cancels a subscription at once with a DELETE carrying the idempotency key", async () => {
		const captured: Captured[] = [];
		const gateway = new StripePaymentGateway({
			fetch: fakeFetch(200, { id: "sub_1", status: "canceled" }, captured),
			secretKey: "sk_test_value",
		});
		await gateway.cancelSubscription({
			subscriptionId: "sub_1",
			idempotencyKey: "cancel-1",
		});
		expect(captured[0]?.url).toBe(
			"https://api.stripe.com/v1/subscriptions/sub_1",
		);
		expect(captured[0]?.method).toBe("DELETE");
		expect(captured[0]?.headers["Idempotency-Key"]).toBe("cancel-1");
	});

	it("creates a customer portal session for the customer", async () => {
		const captured: Captured[] = [];
		const gateway = new StripePaymentGateway({
			fetch: fakeFetch(
				200,
				{ url: "https://billing.stripe.com/p/session/bps_1" },
				captured,
			),
			secretKey: "sk_test_value",
		});
		expect(
			await gateway.createPortalSession({
				customerId: "cus_a",
				returnUrl: "https://example.test/billing",
			}),
		).toEqual({ url: "https://billing.stripe.com/p/session/bps_1" });
		const [request] = captured;
		expect(request?.url).toBe(
			"https://api.stripe.com/v1/billing_portal/sessions",
		);
		const body = new URLSearchParams(request?.body);
		expect(body.get("customer")).toBe("cus_a");
		expect(body.get("return_url")).toBe("https://example.test/billing");
	});

	it("throws with the HTTP status and no response body when Stripe refuses the request", async () => {
		const gateway = new StripePaymentGateway({
			fetch: fakeFetch(
				402,
				{ error: { message: "card_declined sk_test_value" } },
				[],
			),
			secretKey: "sk_test_value",
		});
		await expect(
			gateway.createPortalSession({
				customerId: "cus_a",
				returnUrl: "https://example.test/billing",
			}),
		).rejects.toThrow("stripeRequestFailed:402");
	});
});
