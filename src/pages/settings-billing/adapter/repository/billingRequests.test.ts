import { afterEach, describe, expect, it, vi } from "vitest";
import {
	cancelBilling,
	openBillingPortal,
	startBillingCheckout,
	withdrawBillingCancel,
} from "./billingRequests";

type Call = { url: string; init: RequestInit };

const stubFetch = (status: number, body: unknown) => {
	const calls: Call[] = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init: RequestInit) => {
			calls.push({ url, init });
			return new Response(JSON.stringify(body), {
				status,
				headers: { "content-type": "application/json" },
			});
		}),
	);
	return calls;
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("billingRequests", () => {
	it.each([
		{
			name: "cancel",
			run: () => cancelBilling(),
			url: "/api/billing/cancel",
			body: { status: "cancelScheduled" },
		},
		{
			name: "withdraw cancel",
			run: () => withdrawBillingCancel(),
			url: "/api/billing/cancel/withdraw",
			body: { status: "active" },
		},
		{
			name: "open portal",
			run: () => openBillingPortal(),
			url: "/api/billing/portal",
			body: { url: "https://billing.example.test/session" },
		},
	])("$name posts to $url", async ({ run, url, body }) => {
		const calls = stubFetch(200, body);
		await expect(run()).resolves.toEqual(body);
		expect(calls[0]?.url).toBe(url);
		expect(calls[0]?.init.method).toBe("POST");
	});

	it("checkout posts the plan id and returns the Stripe url", async () => {
		const calls = stubFetch(200, { url: "https://checkout.example.test/s" });
		await expect(startBillingCheckout("plan-standard")).resolves.toEqual({
			url: "https://checkout.example.test/s",
		});
		expect(calls[0]?.url).toBe("/api/billing/checkout");
		expect(calls[0]?.init.method).toBe("POST");
		expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
			planId: "plan-standard",
		});
	});

	it.each([
		{ status: 409, name: "conflict" },
		{ status: 403, name: "forbidden" },
	])("throws when the server answers $status ($name)", async ({ status }) => {
		stubFetch(status, { error: "x" });
		await expect(cancelBilling()).rejects.toThrow(String(status));
	});
});
