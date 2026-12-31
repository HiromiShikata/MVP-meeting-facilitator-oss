import type {
	StripeCheckoutSessionStatus,
	StripeGateway,
} from "../../domain/usecase/adapter-interface/gateway/StripeGateway";

type FetchLike = typeof fetch;

export const STRIPE_API_VERSION = "2026-12-16.endive";

export class StripePaymentGateway implements StripeGateway {
	private readonly fetchImpl: FetchLike;
	private readonly secretKey: string;
	private readonly taxRateId: string | undefined;
	private readonly apiBaseUrl: string;

	constructor(deps: {
		fetch: FetchLike;
		secretKey: string;
		taxRateId?: string;
		apiBaseUrl?: string;
	}) {
		this.fetchImpl = deps.fetch;
		this.secretKey = deps.secretKey;
		this.taxRateId = deps.taxRateId;
		this.apiBaseUrl = deps.apiBaseUrl ?? "https://api.stripe.com";
	}

	async createCheckoutSession(input: {
		tenantId: string;
		productKey: string;
		priceId: string;
		successUrl: string;
		cancelUrl: string;
		idempotencyKey: string;
	}) {
		const parameters = new URLSearchParams([
			["mode", "subscription"],
			["adaptive_pricing[enabled]", "false"],
			["locale", "ja"],
			["allowed_payment_method_types[0]", "card"],
			["client_reference_id", input.tenantId],
			["metadata[product]", input.productKey],
			["metadata[tenant_id]", input.tenantId],
			["subscription_data[metadata][product]", input.productKey],
			["subscription_data[metadata][tenant_id]", input.tenantId],
			["line_items[0][price]", input.priceId],
			["line_items[0][quantity]", "1"],
			["success_url", input.successUrl],
			["cancel_url", input.cancelUrl],
		]);
		if (this.taxRateId !== undefined)
			parameters.set("subscription_data[default_tax_rates][0]", this.taxRateId);
		const json = await this.request(
			"POST",
			"/v1/checkout/sessions",
			parameters,
			input.idempotencyKey,
		);
		return { id: idOf(json), url: urlOf(json) };
	}

	async retrieveCheckoutSession(sessionId: string) {
		const json = await this.request(
			"GET",
			`/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
			null,
			null,
		);
		return {
			id: idOf(json),
			status: checkoutStatusOf(json),
			url: typeof json.url === "string" ? json.url : null,
		};
	}

	async setSubscriptionCancelAtPeriodEnd(input: {
		subscriptionId: string;
		cancelAtPeriodEnd: boolean;
		idempotencyKey: string;
	}) {
		await this.request(
			"POST",
			`/v1/subscriptions/${encodeURIComponent(input.subscriptionId)}`,
			new URLSearchParams([
				["cancel_at_period_end", String(input.cancelAtPeriodEnd)],
			]),
			input.idempotencyKey,
		);
	}

	async cancelSubscription(input: {
		subscriptionId: string;
		idempotencyKey: string;
	}) {
		await this.request(
			"DELETE",
			`/v1/subscriptions/${encodeURIComponent(input.subscriptionId)}`,
			null,
			input.idempotencyKey,
		);
	}

	async createPortalSession(input: { customerId: string; returnUrl: string }) {
		const json = await this.request(
			"POST",
			"/v1/billing_portal/sessions",
			new URLSearchParams([
				["customer", input.customerId],
				["return_url", input.returnUrl],
			]),
			null,
		);
		return { url: urlOf(json) };
	}

	private async request(
		method: "GET" | "POST" | "DELETE",
		path: string,
		body: URLSearchParams | null,
		idempotencyKey: string | null,
	): Promise<Record<string, unknown>> {
		const response = await this.fetchImpl(`${this.apiBaseUrl}${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${this.secretKey}`,
				"Stripe-Version": STRIPE_API_VERSION,
				...(body === null
					? {}
					: { "Content-Type": "application/x-www-form-urlencoded" }),
				...(idempotencyKey === null
					? {}
					: { "Idempotency-Key": idempotencyKey }),
			},
			body: body === null ? undefined : body.toString(),
		});
		if (!response.ok) throw new Error(`stripeRequestFailed:${response.status}`);
		return (await response.json()) as Record<string, unknown>;
	}
}

const idOf = (json: Record<string, unknown>) => {
	const id = json.id;
	if (typeof id !== "string") throw new Error("stripeResponseInvalid");
	return id;
};

const urlOf = (json: Record<string, unknown>) => {
	const url = json.url;
	if (typeof url !== "string") throw new Error("stripeResponseInvalid");
	return url;
};

const checkoutStatusOf = (
	json: Record<string, unknown>,
): StripeCheckoutSessionStatus => {
	const status = json.status;
	if (status === "open" || status === "complete" || status === "expired")
		return status;
	throw new Error("stripeResponseInvalid");
};
