const toBase64 = (bytes: Uint8Array): string =>
	btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string): Uint8Array =>
	Uint8Array.from(atob(value), (character) => character.charCodeAt(0));

export async function importSecretKey(raw: Uint8Array): Promise<CryptoKey> {
	if (raw.length !== 32) throw new Error("secret key must be 256 bits");
	return crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, [
		"encrypt",
		"decrypt",
	]);
}

export async function encryptSecret(
	key: CryptoKey,
	plaintext: string,
): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const cipher = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv: iv as BufferSource },
		key,
		new TextEncoder().encode(plaintext),
	);
	const bytes = new Uint8Array(iv.length + cipher.byteLength);
	bytes.set(iv, 0);
	bytes.set(new Uint8Array(cipher), iv.length);
	return toBase64(bytes);
}

export async function decryptSecret(
	key: CryptoKey,
	value: string,
): Promise<string> {
	const bytes = fromBase64(value);
	const plain = await crypto.subtle.decrypt(
		{ name: "AES-GCM", iv: bytes.slice(0, 12) as BufferSource },
		key,
		bytes.slice(12) as BufferSource,
	);
	return new TextDecoder().decode(plain);
}
