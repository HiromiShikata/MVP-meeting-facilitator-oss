import { afterEach, describe, expect, it } from "vitest";
import { apiFailureMessage } from "../../presentation/apiFailureMessage";
import { ApiError } from "../../repository/http/apiRequest";
import { createPaidSaasHarness, OWNER_EMAIL } from "./paidSaasSqlHarness";

describe("invited paid sign-up", () => {
	let harness: ReturnType<typeof createPaidSaasHarness>;

	afterEach(() => harness?.stop());

	it("rejects an unlisted address at every sign-up step without side effects", async () => {
		harness = createPaidSaasHarness();
		harness.env.PAID_SIGN_UP_ENABLED = "invited";
		(harness.env as Record<string, string>).PAID_SIGN_UP_INVITED_EMAILS =
			"listed@example.com, Another@example.com";
		harness.start();

		const email = "unlisted@example.com";
		const first = await harness.call("POST", "/api/sign-up/email", {
			body: { email },
		});
		expect(first.status).toBe(403);
		expect(await first.json()).toEqual({
			error: { message: "現在、新規のお申し込みを受け付けていません。" },
		});

		for (const request of [
			["POST", "/api/sign-up/email/resend"],
			["POST", "/api/sign-up/email/verify"],
			["POST", "/api/sign-up/tenant"],
			["POST", "/api/billing/checkout"],
		] as const) {
			const response = await harness.call(request[0], request[1], {
				body: { email, code: "123456", userEmailVerificationId: "missing" },
			});
			expect(response.status < 200 || response.status >= 300).toBe(true);
		}

		expect(harness.mails).toHaveLength(0);
		expect(harness.query("SELECT * FROM users")).toHaveLength(0);
		expect(harness.query("SELECT * FROM tenant_contracts")).toHaveLength(0);
		expect(harness.query("SELECT * FROM tenant_payments")).toHaveLength(0);
	});

	it("accepts listed addresses case-insensitively with surrounding whitespace", async () => {
		harness = createPaidSaasHarness();
		harness.env.PAID_SIGN_UP_ENABLED = "invited";
		(harness.env as Record<string, string>).PAID_SIGN_UP_INVITED_EMAILS =
			"  OWNER@EXAMPLE.COM , other@example.com  ";
		harness.start();

		const response = await harness.call("POST", "/api/sign-up/email", {
			body: { email: " owner@example.com " },
		});
		expect(response.status).toBe(200);
		expect(harness.mails).toHaveLength(1);
	});

	it("keeps public paid screens available without exposing invited addresses", async () => {
		harness = createPaidSaasHarness();
		harness.env.PAID_SIGN_UP_ENABLED = "invited";
		(harness.env as Record<string, string>).PAID_SIGN_UP_INVITED_EMAILS =
			"listed@example.com";
		harness.start();

		const config = await harness.call("GET", "/api/auth/config");
		expect(config.status).toBe(200);
		expect(await config.json()).not.toHaveProperty("listed@example.com");
		const plan = await harness.call("GET", "/api/plan");
		expect(plan.status).toBe(200);
		const refused = await harness.call("POST", "/api/sign-up/email", {
			body: { email: "unlisted@example.com" },
		});
		expect(await refused.json()).toEqual({
			error: { message: "現在、新規のお申し込みを受け付けていません。" },
		});
		const accepted = await harness.call("POST", "/api/sign-up/email", {
			body: { email: "listed@example.com" },
		});
		expect(accepted.status).toBe(200);
	});

	it("keeps a contracted tenant's billing and cancellation available after invitation removal", async () => {
		harness = createPaidSaasHarness();
		harness.env.PAID_SIGN_UP_ENABLED = "invited";
		(harness.env as Record<string, string>).PAID_SIGN_UP_INVITED_EMAILS =
			OWNER_EMAIL;
		harness.start();
		const { tenantId } = await harness.signUpOwner();
		const cookie = await harness.loginOwner();
		expect(
			(
				await harness.call("POST", "/api/billing/checkout", {
					cookie,
					body: { planId: "standard" },
				})
			).status,
		).toBe(200);
		expect(
			(await harness.completedEvent(tenantId, "evt_contract", "sub_contract"))
				.status,
		).toBe(200);
		(harness.env as Record<string, string>).PAID_SIGN_UP_INVITED_EMAILS =
			"other@example.com";
		expect((await harness.call("GET", "/api/billing", { cookie })).status).toBe(
			200,
		);
		expect(
			(await harness.call("POST", "/api/billing/cancel", { cookie })).status,
		).toBe(200);
	});

	it.each(["ended", "paymentFailed"] as const)(
		"lets an unlisted user restart payment of a contract that is %s",
		async (status) => {
			harness = createPaidSaasHarness();
			harness.env.PAID_SIGN_UP_ENABLED = "invited";
			(harness.env as Record<string, string>).PAID_SIGN_UP_INVITED_EMAILS =
				OWNER_EMAIL;
			harness.start();
			const { tenantId } = await harness.signUpOwner();
			const cookie = await harness.loginOwner();
			expect(
				(
					await harness.call("POST", "/api/billing/checkout", {
						cookie,
						body: { planId: "standard" },
					})
				).status,
			).toBe(200);
			expect(
				(
					await harness.completedEvent(
						tenantId,
						`evt_${status}`,
						"sub_contract",
					)
				).status,
			).toBe(200);
			if (status === "ended") {
				expect(
					(
						await harness.deletedEvent(
							tenantId,
							"evt_deleted",
							"sub_contract",
							1793318400,
						)
					).status,
				).toBe(200);
			} else {
				expect(
					(
						await harness.signedWebhook(
							harness.stripeEvent("evt_failed", "invoice.payment_failed", {
								id: "in_failed",
								customer: "cus_example",
								amount_due: 11000,
								parent: {
									type: "subscription_details",
									subscription_details: {
										subscription: "sub_contract",
										metadata: {
											product: "meeting-facilitator",
											tenant_id: tenantId,
										},
									},
								},
							}),
						)
					).status,
				).toBe(200);
			}
			(harness.env as Record<string, string>).PAID_SIGN_UP_INVITED_EMAILS =
				"other@example.com";
			expect(
				(
					await harness.call(
						"POST",
						status === "ended"
							? "/api/billing/checkout"
							: "/api/billing/portal",
						{ cookie, body: { planId: "standard" } },
					)
				).status,
			).toBe(200);
		},
	);

	it("rejects an unlisted user from resuming an unpaid contract", async () => {
		harness = createPaidSaasHarness();
		harness.env.PAID_SIGN_UP_ENABLED = "invited";
		(harness.env as Record<string, string>).PAID_SIGN_UP_INVITED_EMAILS =
			OWNER_EMAIL;
		harness.start();
		const { cookie } = await harness.signUpOwner();
		expect(
			(
				await harness.call("POST", "/api/billing/checkout", {
					cookie,
					body: { planId: "standard" },
				})
			).status,
		).toBe(200);
		(harness.env as Record<string, string>).PAID_SIGN_UP_INVITED_EMAILS =
			"other@example.com";
		const refused = await harness.call("POST", "/api/billing/checkout", {
			cookie,
			body: { planId: "standard" },
		});
		expect(refused.status).toBe(403);
		const body = (await refused.json()) as {
			error: { code: string; message: string };
		};
		expect(body.error.message).toBe(
			"現在、新規のお申し込みを受け付けていません。",
		);
		expect(apiFailureMessage(new ApiError(403, body.error.code))).toBe(
			"現在、新規のお申し込みを受け付けていません。",
		);
	});

	it("handles concurrent checkout and invoice events once", async () => {
		harness = createPaidSaasHarness();
		harness.start();
		const { tenantId, cookie } = await harness.signUpOwner();
		expect(
			(
				await harness.call("POST", "/api/billing/checkout", {
					cookie,
					body: { planId: "standard" },
				})
			).status,
		).toBe(200);
		const periodStart = 1798502400;
		const periodEnd = 1801180800;
		const invoice = harness.stripeEvent("evt_invoice", "invoice.paid", {
			id: "in_concurrent",
			customer: "cus_example",
			amount_due: 11000,
			parent: {
				type: "subscription_details",
				subscription_details: {
					subscription: "sub_concurrent",
					metadata: { product: "meeting-facilitator", tenant_id: tenantId },
				},
			},
			lines: { data: [{ period: { start: periodStart, end: periodEnd } }] },
		});
		const [completed, paid] = await Promise.all([
			harness.completedEvent(tenantId, "evt_checkout", "sub_concurrent"),
			harness.signedWebhook(invoice),
		]);
		expect(completed.status).toBe(200);
		expect(paid.status).toBe(200);
		const contracts = harness.query<{
			status: string;
			stripe_customer_id: string;
			current_period_start_iso: string;
			current_period_end_iso: string;
		}>(
			"SELECT status, stripe_customer_id, current_period_start_iso, current_period_end_iso FROM tenant_contracts WHERE tenant_id = ?",
			tenantId,
		);
		expect(contracts).toEqual([
			{
				status: "active",
				stripe_customer_id: "cus_example",
				current_period_start_iso: new Date(periodStart * 1000).toISOString(),
				current_period_end_iso: new Date(periodEnd * 1000).toISOString(),
			},
		]);
		expect(harness.query("SELECT * FROM tenant_payments")).toHaveLength(1);
	});
});
