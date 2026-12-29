import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createCodeHmacHasher } from "./codeHmac";
import { encodeBase64Url } from "./encoding";

const keyBytes = new Uint8Array(32).map((_, index) => index + 1);
const keyBase64Url = encodeBase64Url(keyBytes);

describe("createCodeHmacHasher", () => {
	it.each(["123456", "000000", "999999"])(
		"returns the HMAC-SHA256 hex of %s under the environment key",
		async (code) => {
			const hash = await createCodeHmacHasher(keyBase64Url);
			expect(await hash(code)).toBe(
				createHmac("sha256", Buffer.from(keyBytes)).update(code).digest("hex"),
			);
		},
	);

	it("does not equal the plain SHA-256 of the code, so a six digit code cannot be recovered without the key", async () => {
		const hash = await createCodeHmacHasher(keyBase64Url);
		expect(await hash("123456")).not.toBe(
			createHash("sha256").update("123456").digest("hex"),
		);
	});

	it.each([
		{ label: "a key of 31 bytes", bytes: new Uint8Array(31) },
		{ label: "a key of 33 bytes", bytes: new Uint8Array(33) },
	])("rejects $label", async ({ bytes }) => {
		await expect(createCodeHmacHasher(encodeBase64Url(bytes))).rejects.toThrow(
			"code hash key must be 32 bytes",
		);
	});
});
