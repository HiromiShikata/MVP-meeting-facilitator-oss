import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyStripeWebhookSignature } from "./stripeWebhookSignature";

const secret = "whsec_test_secret";
const rawBody = '{"id":"evt_1","type":"invoice.paid"}';
const nowSeconds = 1_800_000_000;

const sign = (timestamp: number, body: string, key = secret) =>
	createHmac("sha256", key).update(`${timestamp}.${body}`).digest("hex");

describe("verifyStripeWebhookSignature", () => {
	it.each([
		[
			"a signature made from the timestamp and the raw body",
			`t=${nowSeconds},v1=${sign(nowSeconds, rawBody)}`,
			true,
		],
		[
			"a signature exactly 300 seconds old",
			`t=${nowSeconds - 300},v1=${sign(nowSeconds - 300, rawBody)}`,
			true,
		],
		[
			"a signature 301 seconds old",
			`t=${nowSeconds - 301},v1=${sign(nowSeconds - 301, rawBody)}`,
			false,
		],
		[
			"a timestamp 301 seconds in the future",
			`t=${nowSeconds + 301},v1=${sign(nowSeconds + 301, rawBody)}`,
			false,
		],
		[
			"a signature made with another secret",
			`t=${nowSeconds},v1=${sign(nowSeconds, rawBody, "whsec_other")}`,
			false,
		],
		[
			"a signature over a different body",
			`t=${nowSeconds},v1=${sign(nowSeconds, '{"id":"evt_2"}')}`,
			false,
		],
		[
			"a header with a valid v1 among several v1 values",
			`t=${nowSeconds},v1=${"0".repeat(64)},v1=${sign(nowSeconds, rawBody)}`,
			true,
		],
		["a header without a v1 value", `t=${nowSeconds}`, false],
		["a header without a timestamp", `v1=${sign(nowSeconds, rawBody)}`, false],
		[
			"a header with a non-numeric timestamp",
			`t=abc,v1=${sign(nowSeconds, rawBody)}`,
			false,
		],
		["a missing header", null, false],
	] as const)("accepts or rejects %s", async (_label, header, expected) => {
		expect(
			await verifyStripeWebhookSignature({
				header,
				rawBody,
				secret,
				nowSeconds,
			}),
		).toBe(expected);
	});
});
