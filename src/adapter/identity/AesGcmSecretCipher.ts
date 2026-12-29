import type { SecretCipher } from "../../domain/usecase/adapter-interface/identityPorts";
import { decodeBase64Url, encodeBase64Url } from "./encoding";

const IV_BYTE_LENGTH = 12;

export async function createAesGcmSecretCipher(
	keyBase64Url: string,
): Promise<SecretCipher> {
	const keyBytes = decodeBase64Url(keyBase64Url);
	if (keyBytes.byteLength !== 32)
		throw new Error("secret cipher key must be 32 bytes");
	const key = await crypto.subtle.importKey(
		"raw",
		keyBytes,
		{ name: "AES-GCM" },
		false,
		["encrypt", "decrypt"],
	);
	const encoder = new TextEncoder();
	return {
		async encrypt(plaintext, associatedData) {
			const iv = crypto.getRandomValues(new Uint8Array(IV_BYTE_LENGTH));
			const sealed = new Uint8Array(
				await crypto.subtle.encrypt(
					{
						name: "AES-GCM",
						iv,
						additionalData: encoder.encode(associatedData),
					},
					key,
					encoder.encode(plaintext),
				),
			);
			const packed = new Uint8Array(iv.byteLength + sealed.byteLength);
			packed.set(iv, 0);
			packed.set(sealed, iv.byteLength);
			return encodeBase64Url(packed);
		},
		async decrypt(ciphertext, associatedData) {
			let packed: Uint8Array;
			try {
				packed = decodeBase64Url(ciphertext);
			} catch {
				return null;
			}
			if (packed.byteLength <= IV_BYTE_LENGTH) return null;
			try {
				const plaintext = await crypto.subtle.decrypt(
					{
						name: "AES-GCM",
						iv: packed.slice(0, IV_BYTE_LENGTH),
						additionalData: encoder.encode(associatedData),
					},
					key,
					packed.slice(IV_BYTE_LENGTH),
				);
				return new TextDecoder().decode(plaintext);
			} catch {
				return null;
			}
		},
	};
}
