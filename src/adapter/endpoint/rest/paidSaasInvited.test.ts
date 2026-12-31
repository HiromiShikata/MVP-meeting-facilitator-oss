import { afterEach, describe, expect, it } from "vitest";
import { createPaidSaasHarness } from "./paidSaasSqlHarness";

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
		expect(harness.query("SELECT * FROM payment_records")).toHaveLength(0);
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
});
