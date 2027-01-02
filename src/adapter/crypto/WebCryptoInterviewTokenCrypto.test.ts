import { describe, expect, it } from "vitest";
import { WebCryptoInterviewTokenCrypto } from "./WebCryptoInterviewTokenCrypto";

const URL_SAFE_PATTERN = /^[A-Za-z0-9_-]+$/;

describe("WebCryptoInterviewTokenCrypto", () => {
	it("derives a URL-safe token from the booking id and the secret", async () => {
		const crypto = new WebCryptoInterviewTokenCrypto("test-secret");
		const token = await crypto.signBookingId("booking-1");
		expect(token).toMatch(URL_SAFE_PATTERN);
		expect(token).toHaveLength(43);
		expect(await crypto.signBookingId("booking-1")).toBe(token);
	});

	it("gives different tokens for different booking ids and secrets", async () => {
		const crypto = new WebCryptoInterviewTokenCrypto("test-secret");
		const other = new WebCryptoInterviewTokenCrypto("another-secret");
		const token = await crypto.signBookingId("booking-1");
		expect(await crypto.signBookingId("booking-2")).not.toBe(token);
		expect(await other.signBookingId("booking-1")).not.toBe(token);
	});

	it("stores a hash that is not the token itself and is stable", async () => {
		const crypto = new WebCryptoInterviewTokenCrypto("test-secret");
		const token = await crypto.signBookingId("booking-1");
		const hash = await crypto.hash(token);
		expect(hash).toMatch(URL_SAFE_PATTERN);
		expect(hash).not.toBe(token);
		expect(await crypto.hash(token)).toBe(hash);
		expect(await crypto.hash(`${token}x`)).not.toBe(hash);
	});

	it("rejects an empty secret", () => {
		expect(() => new WebCryptoInterviewTokenCrypto("")).toThrow();
	});
});
