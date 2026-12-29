import { describe, expect, it } from "vitest";
import {
	decodeBase64Url,
	encodeBase64Url,
	pkceS256Challenge,
	sha256Hex,
} from "./encoding";

describe("identity encoding", () => {
	it("round-trips bytes through base64url", () => {
		const bytes = new Uint8Array([0, 251, 255, 16, 62, 63]);
		expect(decodeBase64Url(encodeBase64Url(bytes))).toEqual(bytes);
	});

	it("rejects characters outside base64url", () => {
		expect(() => decodeBase64Url("abc+def")).toThrow();
	});

	it("computes the RFC 7636 S256 code challenge", async () => {
		await expect(
			pkceS256Challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
		).resolves.toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
	});

	it("hashes to hex SHA-256", async () => {
		await expect(sha256Hex("abc")).resolves.toBe(
			"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
		);
	});
});
