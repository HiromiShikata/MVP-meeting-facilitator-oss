import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createPaidSaasHarness,
	OPERATOR_EMAIL,
	type PaidSaasHarness,
} from "./paidSaasSqlHarness";

const INTERNAL_DETAIL = "203.0.113.9";
const BOT_TOKEN = "bot-example";

describe("an unhandled error on /api answers the usual JSON error shape", () => {
	let h: PaidSaasHarness;
	let cookie: string;
	let consoleError: ReturnType<typeof vi.spyOn>;

	beforeEach(async () => {
		h = createPaidSaasHarness();
		h.start();
		consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		cookie = (await h.signUpOwner()).cookie;
		h.setStripeDown(true);
	});

	afterEach(() => {
		consoleError.mockRestore();
		h.stop();
	});

	it("answers 500 with code internalError and no internal detail", async () => {
		const response = await h.call("POST", "/api/billing/checkout", {
			cookie,
			body: { planId: "standard" },
		});
		expect(response.status).toBe(500);
		expect(response.headers.get("content-type")).toContain("application/json");
		const text = await response.text();
		expect(text).not.toContain(INTERNAL_DETAIL);
		expect(JSON.parse(text)).toEqual({ error: { code: "internalError" } });
	});

	it("notifies the operator of the first occurrence without the internal detail", async () => {
		await h.call("POST", "/api/billing/checkout", {
			cookie,
			body: { planId: "standard" },
		});
		const operatorMails = h.mails.filter((mail) => mail.to === OPERATOR_EMAIL);
		expect(operatorMails).toHaveLength(1);
		expect(operatorMails[0]?.subject).toContain("想定外のエラー");
		expect(operatorMails[0]?.text).not.toContain(INTERNAL_DETAIL);
	});
});

describe("an unhandled error on /api/bot answers the usual JSON error shape", () => {
	let h: PaidSaasHarness;
	let consoleError: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		h = createPaidSaasHarness();
		h.start();
		consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		h.failQueriesMatching(/\bmeetings\b/);
	});

	afterEach(() => {
		consoleError.mockRestore();
		h.stop();
	});

	it("answers 500 with code internalError, no internal detail, and notifies the operator", async () => {
		const response = await h.call(
			"POST",
			"/api/bot/meetings/meeting-example/recording/uploads",
			{
				headers: { authorization: `Bearer ${BOT_TOKEN}` },
				body: { sizeBytes: 1024, contentType: "video/mp4" },
			},
		);
		expect(response.status).toBe(500);
		expect(response.headers.get("content-type")).toContain("application/json");
		const text = await response.text();
		expect(text).not.toContain("simulated database outage");
		expect(JSON.parse(text)).toEqual({ error: { code: "internalError" } });
		expect(
			h.mails.filter(
				(mail) =>
					mail.to === OPERATOR_EMAIL && mail.subject.includes("想定外のエラー"),
			),
		).toHaveLength(1);
	});
});
