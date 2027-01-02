import { decodeBase64Url } from "./encoding";

export async function createCodeHmacHasher(
	keyBase64Url: string,
): Promise<(value: string) => Promise<string>> {
	const keyBytes = decodeBase64Url(keyBase64Url);
	if (keyBytes.byteLength !== 32)
		throw new Error("code hash key must be 32 bytes");
	const key = await crypto.subtle.importKey(
		"raw",
		keyBytes,
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	return async (value) => {
		const signature = new Uint8Array(
			await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)),
		);
		return [...signature]
			.map((byte) => byte.toString(16).padStart(2, "0"))
			.join("");
	};
}
