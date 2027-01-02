import { createHmac } from "node:crypto";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { StripeGateway } from "../../../domain/usecase/adapter-interface/gateway/StripeGateway";
import {
	InMemoryTenantCheckoutSessionRepository,
	InMemoryTenantContractRepository,
	InMemoryTenantPaymentRepository,
	InMemoryTenantStripeEventRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import { InMemoryOperatorErrorStateRepository } from "../../../domain/usecase/testDoubles";
import { createStripeWebhookRoutes } from "./billingRoutes";
import { createOperatorErrorHandler } from "./operatorErrorHandler";

describe("operator error notification details", () => {
	it("includes Stripe event identifiers from a signed webhook", async () => {
		const nowIso = "2026-12-28T10:20:30.000Z";
		const webhookSecret = "whsec_test_only";
		const timestamp = Math.floor(Date.parse(nowIso) / 1000);
		const contractRepository = new InMemoryTenantContractRepository([
			{
				tenantId: "tenant-a",
				planId: "standard",
				status: "active",
				currentPeriodStartIso: "2026-12-01T00:00:00.000Z",
				currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
				cancelRequestedAtIso: null,
				deletionScheduledAtIso: null,
				stripeCustomerId: "cus_tenant-a",
				stripeSubscriptionId: "sub_existing",
				lastStripeEventAtIso: null,
			},
		]);
		const sent: Array<{ to: string; subject: string; text: string }> = [];
		const gateway: StripeGateway = {
			createCheckoutSession: async () => ({
				id: "cs_unused",
				url: "https://checkout.example.test/cs_unused",
			}),
			retrieveCheckoutSession: async (sessionId) => ({
				id: sessionId,
				status: "open",
				url: `https://checkout.example.test/${sessionId}`,
			}),
			setSubscriptionCancelAtPeriodEnd: async () => undefined,
			cancelSubscription: async () => undefined,
			createPortalSession: async () => ({
				url: "https://portal.example.test/session",
			}),
		};
		const app = new Hono();
		app.route(
			"/",
			createStripeWebhookRoutes({
				waitMilliseconds: async () => undefined,
				webhookSecret,
				contracts: contractRepository,
				checkouts: new InMemoryTenantCheckoutSessionRepository(),
				payments: new InMemoryTenantPaymentRepository(),
				stripeEvents: new InMemoryTenantStripeEventRepository(),
				clock: { nowIso: () => nowIso },
				stripe: gateway,
				operatorErrors: {
					mailSender: { send: async (mail) => void sent.push(mail) },
					operatorEmail: "operator@example.test",
					states: new InMemoryOperatorErrorStateRepository(),
				},
			}),
		);
		const body = JSON.stringify({
			id: "evt_123",
			created: timestamp,
			type: "checkout.session.completed",
			data: {
				object: {
					id: "cs_123",
					client_reference_id: "tenant-a",
					customer: "cus_tenant-a",
					subscription: "sub_new",
					metadata: { product: "meeting-facilitator", tenant_id: "tenant-a" },
				},
			},
		});
		const signature = `t=${timestamp},v1=${createHmac("sha256", webhookSecret)
			.update(`${timestamp}.${body}`)
			.digest("hex")}`;
		const response = await app.request("/stripe/webhook", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"stripe-signature": signature,
			},
			body,
		});
		const text = sent[0]?.text ?? "";
		expect(response.status).toBe(200);
		expect(text).toContain("Stripe イベント種別: checkout.session.completed");
		expect(text).toContain("Stripe イベント ID: evt_123");
		expect(text).not.toContain(signature);
	});

	it("includes the thrown error stack frame and redacts request secrets", async () => {
		const sent: Array<{ to: string; subject: string; text: string }> = [];
		const error = new TypeError(
			"password=hunter2 session=SESSION-VALUE code=123456 user@example.com body=secret-body query=secret-query cookie=secret-cookie api-key=secret-api-key signature=secret-signature",
		);
		error.cause = new Error("underlying cause message");
		const firstStackFrame = error.stack?.split("\n")[1];
		if (firstStackFrame === undefined) throw new Error("missing error stack");
		const signatureHeader = "t=123456,v1=signature-header-value";
		const errorSpy = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		const app = new Hono();
		app.onError(
			createOperatorErrorHandler({
				clock: { nowIso: () => "2026-12-28T10:20:30.000Z" },
				operator: {
					mailSender: { send: async (input) => void sent.push(input) },
					operatorEmail: "ops@example.com",
					states: new InMemoryOperatorErrorStateRepository(),
				},
			}),
		);
		app.get("/api/tenant/:slug/audit-logs", () => {
			throw error;
		});
		const response = await app.request("/api/tenant/kakuu/audit-logs", {
			headers: { "stripe-signature": signatureHeader },
		});
		const text = sent[0]?.text ?? "";
		expect(response.status).toBe(500);
		expect(text).toContain("2026-12-28T10:20:30.000Z");
		expect(text).toContain("GET");
		expect(text).toContain("/api/tenant/:slug/audit-logs");
		expect(text).toContain("TypeError");
		expect(text).toContain("underlying cause message");
		expect(text).toContain(firstStackFrame);
		for (const secret of [
			"hunter2",
			"SESSION-VALUE",
			"123456",
			"user@example.com",
			"secret-body",
			"secret-query",
			"secret-cookie",
			"secret-api-key",
			"secret-signature",
			signatureHeader,
		])
			expect(text).not.toContain(secret);
		errorSpy.mockRestore();
	});
});
