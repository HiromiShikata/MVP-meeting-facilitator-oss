import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, importSecretKey } from "./secretCipher";

const keyBytes = (fill: number) => new Uint8Array(32).fill(fill);

describe("secretCipher", () => {
	it("round trips a secret through AES-GCM", async () => {
		const key = await importSecretKey(keyBytes(1));
		const encrypted = await encryptSecret(key, "MZXW6YTBOI");
		expect(encrypted).not.toContain("MZXW6YTBOI");
		expect(await decryptSecret(key, encrypted)).toBe("MZXW6YTBOI");
	});

	it("uses a fresh nonce for every encryption of the same value", async () => {
		const key = await importSecretKey(keyBytes(1));
		const first = await encryptSecret(key, "MZXW6YTBOI");
		const second = await encryptSecret(key, "MZXW6YTBOI");
		expect(first).not.toBe(second);
	});

	it.each([["another key", async () => importSecretKey(keyBytes(2)), null]])(
		"fails to decrypt with %s",
		async (_label, otherKey) => {
			const key = await importSecretKey(keyBytes(1));
			const encrypted = await encryptSecret(key, "MZXW6YTBOI");
			await expect(
				decryptSecret(await otherKey(), encrypted),
			).rejects.toThrow();
		},
	);

	it("fails to decrypt a tampered value", async () => {
		const key = await importSecretKey(keyBytes(1));
		const encrypted = await encryptSecret(key, "MZXW6YTBOI");
		const bytes = Uint8Array.from(atob(encrypted), (c) => c.charCodeAt(0));
		bytes[bytes.length - 1] ^= 0x01;
		const tampered = btoa(String.fromCharCode(...bytes));
		await expect(decryptSecret(key, tampered)).rejects.toThrow();
	});

	it("rejects a key that is not 256 bits", async () => {
		await expect(importSecretKey(new Uint8Array(16))).rejects.toThrow();
	});
});
