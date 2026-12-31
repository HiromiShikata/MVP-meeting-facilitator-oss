import { afterEach, describe, expect, it } from "vitest";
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
});
