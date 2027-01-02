import { createHmac } from "node:crypto";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Plan } from "../../../domain/entity/Plan";
import type {
	TenantContract,
	TenantContractStatus,
} from "../../../domain/entity/TenantContract";
import type { StripeGateway } from "../../../domain/usecase/adapter-interface/gateway/StripeGateway";
import {
	InMemoryTenantCheckoutSessionRepository,
	InMemoryTenantContractRepository,
	InMemoryTenantPaymentRepository,
	InMemoryTenantStripeEventRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import { InMemoryOperatorErrorStateRepository } from "../../../domain/usecase/testDoubles";
import {
	createBillingRoutes,
	createStripeWebhookRoutes,
} from "./billingRoutes";

const nowIso = "2026-01-20T00:00:00.000Z";
const nowSeconds = Math.floor(Date.parse(nowIso) / 1000);
const webhookSecret = "whsec_routes_test";

const plans: Plan[] = [
	{
		id: "standard",
		monthlyAmountExcludingTaxYen: 1000,
		monthlyAmountIncludingTaxYen: 1100,
		includedMeetingMinutes: 1800,
		billingPeriod: "monthly",
		stripePriceId: "price_standard",
	},
];

const contractOf = (
	tenantId: string,
	status: TenantContractStatus,
	overrides: Partial<TenantContract> = {},
): TenantContract => ({
	tenantId,
	planId: "standard",
	status,
	currentPeriodStartIso: "2026-01-01T00:00:00.000Z",
	currentPeriodEndIso: "2026-02-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: `cus_${tenantId}`,
	stripeSubscriptionId: `sub_${tenantId}`,
	lastStripeEventAtIso: null,
	...overrides,
});

type StripeCall = { name: string; input: unknown };

const fakeStripe = (
	failCancel = false,
	beforeCancelReturns?: () => Promise<void>,
	beforeRetrieveReturns?: () => Promise<void>,
) => {
	const calls: StripeCall[] = [];
	const sessions = new Map<string, "open" | "complete" | "expired">();
	const gateway: StripeGateway = {
		async createCheckoutSession(input) {
			calls.push({ name: "createCheckoutSession", input });
			const id = `cs_${calls.filter((call) => call.name === "createCheckoutSession").length}`;
			sessions.set(id, "open");
			return { id, url: `https://checkout.example.test/${id}` };
		},
		async retrieveCheckoutSession(sessionId) {
			calls.push({ name: "retrieveCheckoutSession", input: { sessionId } });
			await beforeRetrieveReturns?.();
			return {
				id: sessionId,
				status: sessions.get(sessionId) ?? "open",
				url: `https://checkout.example.test/${sessionId}`,
			};
		},
		async setSubscriptionCancelAtPeriodEnd(input) {
			calls.push({ name: "setSubscriptionCancelAtPeriodEnd", input });
			if (failCancel) throw new Error("stripeRequestFailed:500");
			await beforeCancelReturns?.();
		},
		async cancelSubscription(input) {
			calls.push({ name: "cancelSubscription", input });
			if (failCancel) throw new Error("stripeRequestFailed:500");
		},
		async createPortalSession(input) {
			calls.push({ name: "createPortalSession", input });
			return { url: "https://portal.example.test/bps_1" };
		},
	};
	return { gateway, calls, sessions };
};

const setup = (
	contracts: TenantContract[],
	options: {
		agreed?: boolean;
		permitted?: boolean;
		failCancel?: boolean;
		beforeCancelReturns?: () => Promise<void>;
		beforeRetrieveReturns?: () => Promise<void>;
	} = {},
) => {
	const contractRepository = new InMemoryTenantContractRepository(contracts);
	const checkoutRepository = new InMemoryTenantCheckoutSessionRepository();
	const paymentRepository = new InMemoryTenantPaymentRepository();
	const usageRepository = new InMemoryTenantUsageRepository();
	const eventRepository = new InMemoryTenantStripeEventRepository();
	const { gateway, calls, sessions } = fakeStripe(
		options.failCancel,
		options.beforeCancelReturns,
		options.beforeRetrieveReturns,
	);
	const mails: { to: string; subject: string; text: string }[] = [];
	const operatorStates = new InMemoryOperatorErrorStateRepository();
	let counter = 0;
	const deps = {
		contracts: contractRepository,
		checkouts: checkoutRepository,
		payments: paymentRepository,
		usages: usageRepository,
		plans,
		stripe: gateway,
		clock: { nowIso: () => nowIso },
		newId: () => `id-${++counter}`,
		userHasAgreedCurrentTerms: async () => options.agreed ?? true,
		requirePermission: async () => options.permitted ?? true,
		appBaseUrl: "https://example.test",
	};
	const auth = {
		requireAuth: async (context: {
			req: { header(name: string): string | undefined };
			json(body: unknown, status: number): Response;
		}) => {
			const tenantId = context.req.header("x-tenant");
			const userId = context.req.header("x-user");
			if (!tenantId || !userId) {
				context.json({ error: { code: "invalidCredentials" } }, 401);
				return null;
			}
			return { tenant: { id: tenantId, slug: "acme" }, user: { id: userId } };
		},
	};
	const app = new Hono();
	app.route("/", createBillingRoutes(deps, auth as never));
	app.route(
		"/",
		createStripeWebhookRoutes({
			waitMilliseconds: async () => undefined,
			webhookSecret,
			contracts: contractRepository,
			checkouts: checkoutRepository,
			payments: paymentRepository,
			stripeEvents: eventRepository,
			clock: { nowIso: () => nowIso },
			stripe: gateway,
			operatorErrors: {
				mailSender: { send: async (mail) => void mails.push(mail) },
				operatorEmail: "operator@example.test",
				states: operatorStates,
			},
		}),
	);
	return {
		app,
		contractRepository,
		checkoutRepository,
		paymentRepository,
		usageRepository,
		eventRepository,
		calls,
		sessions,
		mails,
	};
};

const authed = (tenantId: string, init: RequestInit = {}): RequestInit => ({
	...init,
	headers: {
		"x-tenant": tenantId,
		"x-user": `user-of-${tenantId}`,
		"content-type": "application/json",
		...(init.headers as Record<string, string>),
	},
});

const signed = (
	body: string,
	timestamp = nowSeconds,
	secret = webhookSecret,
) => ({
	method: "POST",
	headers: {
		"content-type": "application/json",
		"stripe-signature": `t=${timestamp},v1=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`,
	},
	body,
});

describe("GET /billing", () => {
	it("refuses a request without a signed-in user", async () => {
		const { app } = setup([]);
		expect((await app.request("/billing")).status).toBe(401);
	});

	it("refuses a user without the manageContract permission", async () => {
		const { app } = setup([contractOf("tenant-a", "active")], {
			permitted: false,
		});
		expect((await app.request("/billing", authed("tenant-a"))).status).toBe(
			403,
		);
	});

	it("shows null when the tenant has no contract", async () => {
		const { app } = setup([]);
		const response = await app.request("/billing", authed("tenant-a"));
		expect(await response.json()).toEqual({ contract: null, payments: [] });
	});

	it("counts the used minutes of the current period from the usage records", async () => {
		const { app, usageRepository } = setup([contractOf("tenant-a", "active")]);
		await usageRepository.add({
			tenantId: "tenant-a",
			periodStartIso: "2026-01-01T00:00:00.000Z",
			meetingId: "m1",
			usedMinutes: 700,
		});
		await usageRepository.add({
			tenantId: "tenant-a",
			periodStartIso: "2025-12-01T00:00:00.000Z",
			meetingId: "m0",
			usedMinutes: 900,
		});
		await usageRepository.add({
			tenantId: "tenant-b",
			periodStartIso: "2026-01-01T00:00:00.000Z",
			meetingId: "m2",
			usedMinutes: 900,
		});
		const body = (await (
			await app.request("/billing", authed("tenant-a"))
		).json()) as {
			contract: { usedMeetingMinutes: number; remainingMeetingMinutes: number };
		};
		expect(body.contract.usedMeetingMinutes).toBe(700);
		expect(body.contract.remainingMeetingMinutes).toBe(1100);
	});

	it("shows the monthly amount of the contract's plan with and without tax", async () => {
		const { app } = setup([contractOf("tenant-a", "active")]);
		const body = (await (
			await app.request("/billing", authed("tenant-a"))
		).json()) as {
			contract: {
				monthlyAmountIncludingTaxYen: number;
				monthlyAmountExcludingTaxYen: number;
			};
		};
		expect(body.contract.monthlyAmountIncludingTaxYen).toBe(1100);
		expect(body.contract.monthlyAmountExcludingTaxYen).toBe(1000);
	});

	it("fails the request when the contract names a plan that is not configured", async () => {
		const { app } = setup([
			contractOf("tenant-a", "active", { planId: "retired" }),
		]);
		expect((await app.request("/billing", authed("tenant-a"))).status).toBe(
			500,
		);
	});

	it("shows only the signed-in tenant's contract, remaining minutes and payments", async () => {
		const { app, contractRepository, paymentRepository } = setup([
			contractOf("tenant-a", "active"),
			contractOf("tenant-b", "paymentFailed"),
		]);
		await paymentRepository.save({
			stripeInvoiceId: "in_a",
			tenantId: "tenant-a",
			result: "succeeded",
			amountIncludingTaxYen: 1100,
			occurredAtIso: "2026-01-02T00:00:00.000Z",
		});
		await paymentRepository.save({
			stripeInvoiceId: "in_b",
			tenantId: "tenant-b",
			result: "failed",
			amountIncludingTaxYen: 1100,
			occurredAtIso: "2026-01-02T00:00:00.000Z",
		});
		const body = await (
			await app.request("/billing", authed("tenant-a"))
		).json();
		expect(body).toEqual({
			contract: {
				status: "active",
				planId: "standard",
				currentPeriodStartIso: "2026-01-01T00:00:00.000Z",
				currentPeriodEndIso: "2026-02-01T00:00:00.000Z",
				cancelRequestedAtIso: null,
				deletionScheduledAtIso: null,
				includedMeetingMinutes: 1800,
				usedMeetingMinutes: 0,
				remainingMeetingMinutes: 1800,
				monthlyAmountIncludingTaxYen: 1100,
				monthlyAmountExcludingTaxYen: 1000,
			},
			payments: [
				{
					stripeInvoiceId: "in_a",
					result: "succeeded",
					amountIncludingTaxYen: 1100,
					occurredAtIso: "2026-01-02T00:00:00.000Z",
				},
			],
		});
		expect((await contractRepository.findByTenantId("tenant-b"))?.status).toBe(
			"paymentFailed",
		);
	});
});

describe("POST /billing/checkout", () => {
	it("refuses when the user has not agreed to the current terms", async () => {
		const { app, calls } = setup([], { agreed: false });
		const response = await app.request(
			"/billing/checkout",
			authed("tenant-a", {
				method: "POST",
				body: JSON.stringify({ planId: "standard" }),
			}),
		);
		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({
			error: { code: "termsNotAgreed" },
		});
		expect(calls).toEqual([]);
	});

	it("refuses an unknown plan", async () => {
		const { app, calls } = setup([]);
		const response = await app.request(
			"/billing/checkout",
			authed("tenant-a", {
				method: "POST",
				body: JSON.stringify({ planId: "free" }),
			}),
		);
		expect(response.status).toBe(422);
		expect(calls).toEqual([]);
	});

	it("refuses a tenant that already has a paid or stopped contract", async () => {
		const { app, calls } = setup([contractOf("tenant-a", "active")]);
		const response = await app.request(
			"/billing/checkout",
			authed("tenant-a", {
				method: "POST",
				body: JSON.stringify({ planId: "standard" }),
			}),
		);
		expect(response.status).toBe(409);
		expect(calls).toEqual([]);
	});

	it("creates the Checkout Session and records the contract as awaiting payment", async () => {
		const { app, contractRepository, calls } = setup([]);
		const response = await app.request(
			"/billing/checkout",
			authed("tenant-a", {
				method: "POST",
				body: JSON.stringify({ planId: "standard" }),
			}),
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			url: "https://checkout.example.test/cs_1",
		});
		expect(calls).toEqual([
			{
				name: "createCheckoutSession",
				input: {
					tenantId: "tenant-a",
					productKey: "meeting-facilitator",
					priceId: "price_standard",
					successUrl:
						"https://example.test/acme/settings/billing?checkout=success",
					cancelUrl:
						"https://example.test/acme/settings/billing?checkout=cancel",
					idempotencyKey: "id-1",
				},
			},
		]);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"awaitingPayment",
		);
	});
});

describe("POST /billing/cancel and /billing/cancel/withdraw", () => {
	it.each([
		{
			path: "/billing/cancel",
			contract: contractOf("tenant-a", "active"),
		},
		{
			path: "/billing/cancel/withdraw",
			contract: contractOf("tenant-a", "cancelScheduled", {
				cancelRequestedAtIso: "2026-01-10T00:00:00.000Z",
			}),
		},
	])(
		"keeps a webhook deletion when $path saves after the webhook",
		async ({ path, contract }) => {
			let app: Hono;
			const setupResult = setup([contract], {
				beforeCancelReturns: async () => {
					expect(
						await deliver(
							app,
							subscriptionEvent(
								`evt_interleaving_${path}`,
								"customer.subscription.deleted",
								nowSeconds,
								"sub_tenant-a",
								"tenant-a",
							),
						),
					).toBe(200);
				},
			});
			app = setupResult.app;

			expect(
				(await app.request(path, authed("tenant-a", { method: "POST" })))
					.status,
			).toBe(200);
			expect(
				await setupResult.contractRepository.findByTenantId("tenant-a"),
			).toMatchObject({
				status: "ended",
				deletionScheduledAtIso: "2026-05-30T00:00:00.000Z",
			});
		},
	);

	it("moves an active contract to cancelScheduled once and keeps it there on a repeat", async () => {
		const { app, contractRepository, calls } = setup([
			contractOf("tenant-a", "active"),
		]);
		expect(
			(
				await app.request(
					"/billing/cancel",
					authed("tenant-a", { method: "POST" }),
				)
			).status,
		).toBe(200);
		const contract = await contractRepository.findByTenantId("tenant-a");
		expect(contract?.status).toBe("cancelScheduled");
		expect(contract?.cancelRequestedAtIso).toBe(nowIso);
		expect(
			(
				await app.request(
					"/billing/cancel",
					authed("tenant-a", { method: "POST" }),
				)
			).status,
		).toBe(200);
		expect(
			calls.filter((call) => call.name === "setSubscriptionCancelAtPeriodEnd"),
		).toHaveLength(1);
	});

	it("refuses a cancellation for a contract that is awaiting payment", async () => {
		const { app, calls } = setup([contractOf("tenant-a", "awaitingPayment")]);
		expect(
			(
				await app.request(
					"/billing/cancel",
					authed("tenant-a", { method: "POST" }),
				)
			).status,
		).toBe(409);
		expect(calls).toEqual([]);
	});

	it("keeps the contract active when Stripe refuses the cancellation", async () => {
		const { app, contractRepository } = setup(
			[contractOf("tenant-a", "active")],
			{ failCancel: true },
		);
		expect(
			(
				await app.request(
					"/billing/cancel",
					authed("tenant-a", { method: "POST" }),
				)
			).status,
		).toBe(500);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
	});

	it("withdraws a cancellation back to active and clears the request time", async () => {
		const { app, contractRepository, calls } = setup([
			contractOf("tenant-a", "cancelScheduled", {
				cancelRequestedAtIso: "2026-01-10T00:00:00.000Z",
			}),
		]);
		expect(
			(
				await app.request(
					"/billing/cancel/withdraw",
					authed("tenant-a", { method: "POST" }),
				)
			).status,
		).toBe(200);
		const contract = await contractRepository.findByTenantId("tenant-a");
		expect(contract?.status).toBe("active");
		expect(contract?.cancelRequestedAtIso).toBeNull();
		expect(calls).toEqual([
			{
				name: "setSubscriptionCancelAtPeriodEnd",
				input: {
					subscriptionId: "sub_tenant-a",
					cancelAtPeriodEnd: false,
					idempotencyKey: "id-1",
				},
			},
		]);
	});
});

describe("POST /billing/portal", () => {
	it("opens the customer portal for the tenant's customer", async () => {
		const { app, calls } = setup([contractOf("tenant-a", "active")]);
		const response = await app.request(
			"/billing/portal",
			authed("tenant-a", { method: "POST" }),
		);
		expect(await response.json()).toEqual({
			url: "https://portal.example.test/bps_1",
		});
		expect(calls).toEqual([
			{
				name: "createPortalSession",
				input: {
					customerId: "cus_tenant-a",
					returnUrl: "https://example.test/acme/settings/billing",
				},
			},
		]);
	});

	it("refuses a tenant with no Stripe customer", async () => {
		const { app, calls } = setup([
			contractOf("tenant-a", "awaitingPayment", { stripeCustomerId: null }),
		]);
		expect(
			(
				await app.request(
					"/billing/portal",
					authed("tenant-a", { method: "POST" }),
				)
			).status,
		).toBe(409);
		expect(calls).toEqual([]);
	});
});

describe("POST /stripe/webhook", () => {
	const invoicePaid = JSON.stringify({
		id: "evt_paid",
		created: nowSeconds,
		type: "invoice.paid",
		data: {
			object: {
				id: "in_1",
				customer: "cus_tenant-a",
				amount_due: 1100,
				parent: {
					type: "subscription_details",
					subscription_details: {
						subscription: "sub_tenant-a",
						metadata: { product: "meeting-facilitator", tenant_id: "tenant-a" },
					},
				},
				lines: { data: [{ period: { start: 1769904000, end: 1772323200 } }] },
			},
		},
	});

	it("refuses a body whose signature does not match", async () => {
		const { app, contractRepository } = setup([
			contractOf("tenant-a", "awaitingPayment"),
		]);
		const response = await app.request(
			"/stripe/webhook",
			signed(invoicePaid, nowSeconds, "whsec_wrong"),
		);
		expect(response.status).toBe(400);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"awaitingPayment",
		);
	});

	it("refuses a signed body that is not valid JSON", async () => {
		const { app } = setup([]);
		expect(
			(await app.request("/stripe/webhook", signed("{not json"))).status,
		).toBe(400);
	});

	it("applies a signed invoice.paid and changes nothing when the same event arrives again", async () => {
		const { app, contractRepository, paymentRepository } = setup([
			contractOf("tenant-a", "awaitingPayment"),
		]);
		expect(
			(await app.request("/stripe/webhook", signed(invoicePaid))).status,
		).toBe(200);
		const afterFirst = await contractRepository.findByTenantId("tenant-a");
		expect(afterFirst?.status).toBe("active");
		expect(afterFirst?.currentPeriodStartIso).toBe("2026-02-01T00:00:00.000Z");
		expect(
			(await app.request("/stripe/webhook", signed(invoicePaid))).status,
		).toBe(200);
		expect(await contractRepository.findByTenantId("tenant-a")).toEqual(
			afterFirst,
		);
		expect(paymentRepository.rows).toHaveLength(1);
	});

	it.each([
		["invoice before checkout", ["invoice", "checkout"]],
		["checkout before invoice", ["checkout", "invoice"]],
		["invoice and checkout concurrently", ["concurrent"]],
	] as const)("completes the contract for %s", async (_label, order) => {
		const { app, contractRepository, checkoutRepository, paymentRepository } =
			setup([contractOf("tenant-a", "awaitingPayment")]);
		await checkoutRepository.reserve({
			tenantId: "tenant-a",
			expected: null,
			next: {
				planId: "standard",
				attemptId: "attempt-1",
				startedAtIso: nowIso,
			},
		});
		await checkoutRepository.attachStripeSession({
			tenantId: "tenant-a",
			attemptId: "attempt-1",
			stripeSessionId: "cs_for_sub_tenant-a",
		});
		const invoice = invoiceEvent(
			"evt_order_invoice",
			"invoice.paid",
			nowSeconds,
			"in_order",
			"sub_tenant-a",
			"tenant-a",
		);
		const checkout = checkoutEvent(
			"evt_order_checkout",
			nowSeconds,
			"tenant-a",
			"cus_tenant-a",
			"sub_tenant-a",
		);
		if (order[0] === "concurrent") {
			await Promise.all([deliver(app, invoice), deliver(app, checkout)]);
		} else {
			for (const event of order)
				await deliver(app, event === "invoice" ? invoice : checkout);
		}
		const contract = await contractRepository.findByTenantId("tenant-a");
		expect(contract).toMatchObject({
			status: "active",
			stripeCustomerId: "cus_tenant-a",
			currentPeriodStartIso: "2026-02-01T00:00:00.000Z",
			currentPeriodEndIso: "2026-03-01T00:00:00.000Z",
		});
		expect(paymentRepository.rows).toHaveLength(1);
		expect(await checkoutRepository.findByTenantId("tenant-a")).toBeNull();
	});
});

const productKey = "meeting-facilitator";
const laterSeconds = nowSeconds + 60;

const invoiceEvent = (
	eventId: string,
	type: "invoice.paid" | "invoice.payment_failed",
	created: number,
	invoiceId: string,
	subscriptionId: string,
	tenantId: string,
	product = productKey,
) =>
	JSON.stringify({
		id: eventId,
		created,
		type,
		data: {
			object: {
				id: invoiceId,
				customer: "cus_tenant-a",
				amount_due: 1100,
				parent: {
					type: "subscription_details",
					subscription_details: {
						subscription: subscriptionId,
						metadata: { product, tenant_id: tenantId },
					},
				},
				lines: { data: [{ period: { start: 1769904000, end: 1772323200 } }] },
			},
		},
	});

const subscriptionEvent = (
	eventId: string,
	type: "customer.subscription.updated" | "customer.subscription.deleted",
	created: number,
	subscriptionId: string,
	tenantId: string,
	product = productKey,
	cancelAtPeriodEnd = false,
) =>
	JSON.stringify({
		id: eventId,
		created,
		type,
		data: {
			object: {
				id: subscriptionId,
				customer: "cus_tenant-a",
				cancel_at_period_end: cancelAtPeriodEnd,
				current_period_end: 1772323200,
				metadata: { product, tenant_id: tenantId },
			},
		},
	});

const checkoutEvent = (
	eventId: string,
	created: number,
	tenantId: string,
	customerId: string,
	subscriptionId: string,
) =>
	JSON.stringify({
		id: eventId,
		created,
		type: "checkout.session.completed",
		data: {
			object: {
				id: `cs_for_${subscriptionId}`,
				client_reference_id: tenantId,
				customer: customerId,
				subscription: subscriptionId,
				metadata: { product: productKey, tenant_id: tenantId },
			},
		},
	});

const checkout = (app: Hono, tenantId = "tenant-a") =>
	app.request(
		"/billing/checkout",
		authed(tenantId, {
			method: "POST",
			body: JSON.stringify({ planId: "standard" }),
		}),
	);

const deliver = async (app: Hono, body: string) =>
	(await app.request("/stripe/webhook", signed(body))).status;

describe("POST /billing/checkout keeps one open checkout per tenant", () => {
	it("returns the open session's address on a second call without creating another session", async () => {
		const { app, calls } = setup([]);
		expect((await checkout(app)).status).toBe(200);
		expect(await (await checkout(app)).json()).toEqual({
			url: "https://checkout.example.test/cs_1",
		});
		expect(
			calls.filter((call) => call.name === "createCheckoutSession"),
		).toHaveLength(1);
	});

	it("replaces a session that Stripe reports as expired", async () => {
		const { app, sessions, calls } = setup([]);
		await checkout(app);
		sessions.set("cs_1", "expired");
		expect(await (await checkout(app)).json()).toEqual({
			url: "https://checkout.example.test/cs_2",
		});
		expect(
			calls.filter((call) => call.name === "createCheckoutSession"),
		).toHaveLength(2);
	});

	it("refuses a new session while the first one's payment is complete and its webhook is pending", async () => {
		const { app, sessions, calls } = setup([]);
		await checkout(app);
		sessions.set("cs_1", "complete");
		expect((await checkout(app)).status).toBe(409);
		expect(
			calls.filter((call) => call.name === "createCheckoutSession"),
		).toHaveLength(1);
	});
});

const subscriptionEventWithItems = (
	eventId: string,
	type: "customer.subscription.updated" | "customer.subscription.deleted",
	created: number,
	subscriptionId: string,
	tenantId: string,
) =>
	JSON.stringify({
		id: eventId,
		created,
		type,
		data: {
			object: {
				id: subscriptionId,
				customer: "cus_tenant-a",
				...(type === "customer.subscription.updated"
					? { cancel_at_period_end: true }
					: {}),
				items: { data: [{ current_period_end: 1772323200 }] },
				metadata: { product: productKey, tenant_id: tenantId },
			},
		},
	});

it("uses the item period end for subscription updates and deletion", async () => {
	const { app, contractRepository } = setup([contractOf("tenant-a", "active")]);
	expect(
		await deliver(
			app,
			subscriptionEventWithItems(
				"evt_item_update",
				"customer.subscription.updated",
				nowSeconds,
				"sub_tenant-a",
				"tenant-a",
			),
		),
	).toBe(200);
	expect(
		(await contractRepository.findByTenantId("tenant-a"))?.currentPeriodEndIso,
	).toBe("2026-03-01T00:00:00.000Z");
	expect(
		await deliver(
			app,
			subscriptionEventWithItems(
				"evt_item_delete",
				"customer.subscription.deleted",
				laterSeconds,
				"sub_tenant-a",
				"tenant-a",
			),
		),
	).toBe(200);
	expect(
		(await contractRepository.findByTenantId("tenant-a"))?.currentPeriodEndIso,
	).toBe("2026-03-01T00:00:00.000Z");
});

describe("POST /billing/checkout after the contract ended", () => {
	const endedContract = (deletionScheduledAtIso: string) =>
		contractOf("tenant-a", "ended", {
			deletionScheduledAtIso,
			stripeCustomerId: "cus_old",
			stripeSubscriptionId: "sub_old",
			currentPeriodStartIso: "2025-12-01T00:00:00.000Z",
			currentPeriodEndIso: "2026-01-01T00:00:00.000Z",
		});

	it("opens a checkout for an ended contract within its 90 days", async () => {
		const { app } = setup([endedContract("2026-04-20T00:00:00.000Z")]);
		expect((await checkout(app)).status).toBe(200);
	});

	it("refuses a checkout once the deletion date has passed", async () => {
		const { app, calls } = setup([endedContract("2026-01-10T00:00:00.000Z")]);
		expect((await checkout(app)).status).toBe(409);
		expect(calls).toEqual([]);
	});

	it("keeps the deletion date until the payment is confirmed, then clears the old Stripe ids and starts a new period", async () => {
		const { app, contractRepository, paymentRepository } = setup([
			endedContract("2026-04-20T00:00:00.000Z"),
		]);
		await paymentRepository.save({
			stripeInvoiceId: "in_old",
			tenantId: "tenant-a",
			result: "succeeded",
			amountIncludingTaxYen: 1100,
			occurredAtIso: "2025-12-02T00:00:00.000Z",
		});
		await checkout(app);
		expect(
			(await contractRepository.findByTenantId("tenant-a"))
				?.deletionScheduledAtIso,
		).toBe("2026-04-20T00:00:00.000Z");
		expect(
			await deliver(
				app,
				checkoutEvent(
					"evt_reopen",
					nowSeconds,
					"tenant-a",
					"cus_new",
					"sub_new",
				),
			),
		).toBe(200);
		expect(await contractRepository.findByTenantId("tenant-a")).toMatchObject({
			status: "active",
			deletionScheduledAtIso: null,
			stripeCustomerId: "cus_new",
			stripeSubscriptionId: "sub_new",
			currentPeriodStartIso: nowIso,
		});
		expect(paymentRepository.rows.map((row) => row.stripeInvoiceId)).toEqual([
			"in_old",
		]);
	});
});

describe("POST /stripe/webhook binds each event to this product and the contract's subscription", () => {
	it("ignores a deletion of another subscription of the same customer", async () => {
		const { app, contractRepository } = setup([
			contractOf("tenant-a", "active"),
		]);
		expect(
			await deliver(
				app,
				subscriptionEvent(
					"evt_other_deleted",
					"customer.subscription.deleted",
					nowSeconds,
					"sub_other",
					"tenant-a",
				),
			),
		).toBe(200);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
	});

	it("ignores an event of another product that names the same tenant", async () => {
		const { app, contractRepository } = setup([
			contractOf("tenant-a", "active"),
		]);
		expect(
			await deliver(
				app,
				subscriptionEvent(
					"evt_foreign_deleted",
					"customer.subscription.deleted",
					nowSeconds,
					"sub_tenant-a",
					"tenant-a",
					"another-product",
				),
			),
		).toBe(200);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
	});

	it("records the payment of an invoice of another subscription of the same customer without changing the contract", async () => {
		const { app, contractRepository, paymentRepository } = setup([
			contractOf("tenant-a", "paymentFailed"),
		]);
		expect(
			await deliver(
				app,
				invoiceEvent(
					"evt_other_paid",
					"invoice.paid",
					nowSeconds,
					"in_other",
					"sub_other",
					"tenant-a",
				),
			),
		).toBe(200);
		expect(paymentRepository.rows.map((row) => row.stripeInvoiceId)).toEqual([
			"in_other",
		]);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"paymentFailed",
		);
	});

	it("applies an invoice that arrives before the checkout completion, and changes nothing when Stripe sends it again", async () => {
		const { app, contractRepository, paymentRepository } = setup([
			contractOf("tenant-a", "awaitingPayment", {
				stripeCustomerId: null,
				stripeSubscriptionId: null,
				currentPeriodStartIso: null,
			}),
		]);
		const early = invoiceEvent(
			"evt_early_paid",
			"invoice.paid",
			laterSeconds,
			"in_early",
			"sub_tenant-a",
			"tenant-a",
		);
		expect(await deliver(app, early)).toBe(200);
		expect(
			await deliver(
				app,
				checkoutEvent(
					"evt_checkout",
					nowSeconds,
					"tenant-a",
					"cus_tenant-a",
					"sub_tenant-a",
				),
			),
		).toBe(200);
		expect(await deliver(app, early)).toBe(200);
		expect(paymentRepository.rows.map((row) => row.stripeInvoiceId)).toEqual([
			"in_early",
		]);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
	});

	it("keeps the newer state when a payment failure arrives after a later paid invoice", async () => {
		const { app, contractRepository, paymentRepository } = setup([
			contractOf("tenant-a", "active"),
		]);
		await deliver(
			app,
			invoiceEvent(
				"evt_paid_later",
				"invoice.paid",
				laterSeconds,
				"in_2",
				"sub_tenant-a",
				"tenant-a",
			),
		);
		await deliver(
			app,
			invoiceEvent(
				"evt_fail_older",
				"invoice.payment_failed",
				nowSeconds,
				"in_2",
				"sub_tenant-a",
				"tenant-a",
			),
		);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
		expect(paymentRepository.rows.map((row) => row.result)).toEqual([
			"succeeded",
			"failed",
		]);
	});

	it("keeps the ended state when an older update arrives after a deletion", async () => {
		const { app, contractRepository } = setup([
			contractOf("tenant-a", "active"),
		]);
		await deliver(
			app,
			subscriptionEvent(
				"evt_deleted_later",
				"customer.subscription.deleted",
				laterSeconds,
				"sub_tenant-a",
				"tenant-a",
			),
		);
		await deliver(
			app,
			subscriptionEvent(
				"evt_updated_older",
				"customer.subscription.updated",
				nowSeconds,
				"sub_tenant-a",
				"tenant-a",
				productKey,
				true,
			),
		);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"ended",
		);
	});

	it("applies one delivery of an event once when it arrives twice at the same time", async () => {
		const { app, contractRepository, paymentRepository } = setup([
			contractOf("tenant-a", "paymentFailed"),
		]);
		const paid = invoiceEvent(
			"evt_twice",
			"invoice.paid",
			nowSeconds,
			"in_twice",
			"sub_tenant-a",
			"tenant-a",
		);
		await Promise.all([deliver(app, paid), deliver(app, paid)]);
		expect(paymentRepository.rows).toHaveLength(1);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
	});

	it("cancels a second completed subscription at Stripe and tells the operator", async () => {
		const { app, contractRepository, calls, mails } = setup([
			contractOf("tenant-a", "active"),
		]);
		expect(
			await deliver(
				app,
				checkoutEvent(
					"evt_second_checkout",
					laterSeconds,
					"tenant-a",
					"cus_second",
					"sub_second",
				),
			),
		).toBe(200);
		expect(calls).toContainEqual(
			expect.objectContaining({
				name: "cancelSubscription",
				input: expect.objectContaining({ subscriptionId: "sub_second" }),
			}),
		);
		expect(
			(await contractRepository.findByTenantId("tenant-a"))
				?.stripeSubscriptionId,
		).toBe("sub_tenant-a");
		expect(mails).toHaveLength(1);
		expect(mails[0]?.text).toContain("sub_second");
	});
});

describe("billing saves keep webhook writes that leave the last event time unchanged", () => {
	it.each([
		{
			path: "/billing/cancel",
			contract: contractOf("tenant-a", "active", {
				lastStripeEventAtIso: nowIso,
			}),
			event: subscriptionEvent(
				"evt_same_second_cancel",
				"customer.subscription.deleted",
				nowSeconds,
				"sub_tenant-a",
				"tenant-a",
			),
			expected: {
				status: "ended",
				deletionScheduledAtIso: "2026-05-30T00:00:00.000Z",
			},
		},
		{
			path: "/billing/cancel/withdraw",
			contract: contractOf("tenant-a", "cancelScheduled", {
				cancelRequestedAtIso: "2026-01-10T00:00:00.000Z",
				lastStripeEventAtIso: nowIso,
			}),
			event: subscriptionEvent(
				"evt_same_second_withdraw",
				"customer.subscription.deleted",
				nowSeconds,
				"sub_tenant-a",
				"tenant-a",
			),
			expected: {
				status: "ended",
				deletionScheduledAtIso: "2026-05-30T00:00:00.000Z",
			},
		},
		{
			path: "/billing/cancel/withdraw",
			contract: contractOf("tenant-a", "cancelScheduled", {
				cancelRequestedAtIso: "2026-01-10T00:00:00.000Z",
				lastStripeEventAtIso: nowIso,
			}),
			event: invoiceEvent(
				"evt_out_of_order_failure",
				"invoice.payment_failed",
				nowSeconds - 60,
				"in_out_of_order",
				"sub_tenant-a",
				"tenant-a",
			),
			expected: {
				status: "paymentFailed",
				stoppedAtIso: "2026-01-19T23:59:00.000Z",
			},
		},
	])(
		"keeps the webhook $expected.status state when $path saves after it",
		async ({ path, contract, event, expected }) => {
			let app: Hono;
			const setupResult = setup([contract], {
				beforeCancelReturns: async () => {
					expect(await deliver(app, event)).toBe(200);
				},
			});
			app = setupResult.app;
			await app.request(path, authed("tenant-a", { method: "POST" }));
			expect(
				await setupResult.contractRepository.findByTenantId("tenant-a"),
			).toMatchObject(expected);
		},
	);

	it("keeps a subscription started while the open checkout session is retrieved", async () => {
		let app: Hono;
		const setupResult = setup(
			[
				contractOf("tenant-a", "ended", {
					deletionScheduledAtIso: "2026-03-01T00:00:00.000Z",
					lastStripeEventAtIso: nowIso,
				}),
			],
			{
				beforeRetrieveReturns: async () => {
					expect(
						await deliver(
							app,
							checkoutEvent(
								"evt_same_second_checkout",
								nowSeconds,
								"tenant-a",
								"cus_tenant-a",
								"sub_new",
							),
						),
					).toBe(200);
				},
			},
		);
		app = setupResult.app;
		expect((await checkout(app)).status).toBe(200);
		await checkout(app);
		expect(
			await setupResult.contractRepository.findByTenantId("tenant-a"),
		).toMatchObject({
			status: "active",
			stripeSubscriptionId: "sub_new",
			deletionScheduledAtIso: null,
		});
	});
});

describe("POST /billing/checkout does not overwrite a contract stored after its read", () => {
	it("answers checkoutInProgress and keeps the stored contract when a row appears between the reads", async () => {
		const setupResult = setup([]);
		const repository = setupResult.contractRepository;
		const readContract = repository.findByTenantId.bind(repository);
		let reads = 0;
		repository.findByTenantId = async (tenantId: string) => {
			reads += 1;
			if (reads !== 2) return readContract(tenantId);
			repository.rows.set(
				tenantId,
				contractOf(tenantId, "awaitingPayment", {
					planId: "",
					stripeSubscriptionId: null,
					stripeCustomerId: null,
				}),
			);
			return null;
		};
		const response = await checkout(setupResult.app);
		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: { code: "checkoutInProgress" },
		});
		expect(await repository.findByTenantId("tenant-a")).toMatchObject({
			planId: "",
			status: "awaitingPayment",
		});
	});
});
