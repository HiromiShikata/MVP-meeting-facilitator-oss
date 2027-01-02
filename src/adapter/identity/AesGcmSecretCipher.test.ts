import { describe, expect, it } from "vitest";
import { createAesGcmSecretCipher } from "./AesGcmSecretCipher";
import { encodeBase64Url } from "./encoding";

const keyA = encodeBase64Url(new Uint8Array(32).fill(7));
const keyB = encodeBase64Url(new Uint8Array(32).fill(9));
const associatedData = JSON.stringify([
	"tenant-a",
	"https://idp.example.com",
	"client",
]);

describe("createAesGcmSecretCipher", () => {
	it("decrypts the value it sealed with the same associated data", async () => {
		const cipher = await createAesGcmSecretCipher(keyA);
		const sealed = await cipher.encrypt("client-secret-value", associatedData);
		expect(sealed).not.toContain("client-secret-value");
		await expect(cipher.decrypt(sealed, associatedData)).resolves.toBe(
			"client-secret-value",
		);
	});

	it.each([
		{
			name: "a different tenant or issuer binding",
			data: JSON.stringify(["tenant-b", "https://idp.example.com", "client"]),
			key: keyA,
		},
		{ name: "a different environment key", data: associatedData, key: keyB },
	])("refuses to decrypt with $name", async (row) => {
		const sealed = await (await createAesGcmSecretCipher(keyA)).encrypt(
			"client-secret-value",
			associatedData,
		);
		const cipher = await createAesGcmSecretCipher(row.key);
		await expect(cipher.decrypt(sealed, row.data)).resolves.toBeNull();
	});

	it.each([
		{
			name: "a tampered ciphertext",
			transform: (value: string) => {
				const bytes = Buffer.from(value, "base64url");
				bytes[bytes.length - 1] ^= 0x01;
				return bytes.toString("base64url");
			},
		},
		{ name: "a non-base64url value", transform: () => "@@@" },
		{ name: "a value shorter than the nonce", transform: () => "AAAA" },
	])("returns null for $name", async (row) => {
		const cipher = await createAesGcmSecretCipher(keyA);
		const sealed = await cipher.encrypt("client-secret-value", associatedData);
		const tampered = row.transform(sealed);
		expect(tampered).not.toBe(sealed);
		await expect(cipher.decrypt(tampered, associatedData)).resolves.toBeNull();
	});

	it("rejects a key that is not 32 bytes", async () => {
		await expect(
			createAesGcmSecretCipher(encodeBase64Url(new Uint8Array(16))),
		).rejects.toThrow("32 bytes");
	});
});
