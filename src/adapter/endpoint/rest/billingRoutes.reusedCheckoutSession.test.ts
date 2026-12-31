import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Plan } from "../../../domain/entity/Plan";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import type { StripeGateway } from "../../../domain/usecase/adapter-interface/gateway/StripeGateway";
import {
	InMemoryTenantCheckoutSessionRepository,
	InMemoryTenantContractRepository,
	InMemoryTenantPaymentRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import { createBillingRoutes } from "./billingRoutes";

const nowIso = "2026-01-20T00:00:00.000Z";

const plans: Plan[] = [
	{
		id: "standard",
		monthlyAmountExcludingTaxYen: 1000,
		monthlyAmountIncludingTaxYen: 1100,
		includedMeetingMinutes: 1800,
		billingPeriod: "monthly",
		stripePriceId: "price_standard",
	},
	{
		id: "premium",
		monthlyAmountExcludingTaxYen: 2000,
		monthlyAmountIncludingTaxYen: 2200,
		includedMeetingMinutes: 6000,
		billingPeriod: "monthly",
		stripePriceId: "price_premium",
	},
];

const awaitingPaymentContract = (tenantId: string): TenantContract => ({
	tenantId,
	planId: "",
	status: "awaitingPayment",
	currentPeriodStartIso: null,
	currentPeriodEndIso: null,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
});

const openSessionStripe = () => {
	const sessions = new Map<string, "open">();
	const gateway = {
		async createCheckoutSession() {
			const id = `cs_${sessions.size + 1}`;
			sessions.set(id, "open");
			return { id, url: `https://checkout.example.test/${id}` };
		},
		async retrieveCheckoutSession(sessionId: string) {
			return {
				id: sessionId,
				status: sessions.get(sessionId) ?? "open",
				url: `https://checkout.example.test/${sessionId}`,
			};
		},
	} as unknown as StripeGateway;
	return gateway;
};

const checkoutFor = (tenantId: string, planId: string): RequestInit => ({
	headers: {
		"x-tenant": tenantId,
		"x-user": `user-of-${tenantId}`,
	},
	method: "POST",
	body: JSON.stringify({ planId }),
});

describe("POST /billing/checkout reusing an open session", () => {
	it("a reused checkout session keeps the plan it was created for", async () => {
		const contractRepository = new InMemoryTenantContractRepository([
			awaitingPaymentContract("tenant-a"),
		]);
		const app = new Hono();
		app.route(
			"/",
			createBillingRoutes(
				{
					contracts: contractRepository,
					checkouts: new InMemoryTenantCheckoutSessionRepository(),
					payments: new InMemoryTenantPaymentRepository(),
					usages: new InMemoryTenantUsageRepository(),
					plans,
					stripe: openSessionStripe(),
					clock: { nowIso: () => nowIso },
					newId: () => "id-1",
					userHasAgreedCurrentTerms: async () => true,
					requirePermission: async () => true,
					appBaseUrl: "https://example.test",
				},
				{
					requireAuth: async (context: {
						req: { header(name: string): string | undefined };
					}) => {
						const tenantId = context.req.header("x-tenant") ?? "";
						return {
							tenant: { id: tenantId, slug: "acme" },
							user: { id: context.req.header("x-user") ?? "" },
						};
					},
				} as never,
			),
		);

		const first = await app.request(
			"/billing/checkout",
			checkoutFor("tenant-a", "standard"),
		);
		expect(first.status).toBe(200);
		const firstUrl = ((await first.json()) as { url: string }).url;

		const reused = await app.request(
			"/billing/checkout",
			checkoutFor("tenant-a", "premium"),
		);

		expect(reused.status).toBe(200);
		expect(((await reused.json()) as { url: string }).url).toBe(firstUrl);
		expect(contractRepository.rows.get("tenant-a")?.planId).toBe("standard");
	});
});
