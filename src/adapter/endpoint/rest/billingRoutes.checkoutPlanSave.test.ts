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

class PlanSaveFailsOnceContracts extends InMemoryTenantContractRepository {
	private failuresLeft = 1;
	async saveIfLastStripeEventIs(
		contract: TenantContract,
		expectedLastStripeEventAtIso: string | null,
	) {
		if (this.failuresLeft > 0) {
			this.failuresLeft -= 1;
			throw new Error("contractSaveFailed");
		}
		return super.saveIfLastStripeEventIs(
			contract,
			expectedLastStripeEventAtIso,
		);
	}
}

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

const authed = (tenantId: string): RequestInit => ({
	headers: {
		"x-tenant": tenantId,
		"x-user": `user-of-${tenantId}`,
	},
	method: "POST",
	body: JSON.stringify({ planId: "standard" }),
});

describe("POST /billing/checkout after a failed plan save", () => {
	it("saves the plan on the retried checkout after the first attempt's plan save failed", async () => {
		const contractRepository = new PlanSaveFailsOnceContracts([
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

		await app.request("/billing/checkout", authed("tenant-a"));
		const retry = await app.request("/billing/checkout", authed("tenant-a"));

		expect(retry.status).toBe(200);
		expect(contractRepository.rows.get("tenant-a")?.planId).toBe("standard");
	});
});
