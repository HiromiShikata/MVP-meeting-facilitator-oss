export const encodeBase64Url = (bytes: Uint8Array): string => {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
};

export const decodeBase64Url = (value: string): Uint8Array<ArrayBuffer> => {
	if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new Error("invalid base64url");
	const padded = value
		.replace(/-/g, "+")
		.replace(/_/g, "/")
		.padEnd(Math.ceil(value.length / 4) * 4, "=");
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1)
		bytes[index] = binary.charCodeAt(index);
	return bytes;
};

export const randomBase64UrlToken = (byteLength = 32): string =>
	encodeBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));

export const sha256Bytes = async (value: string): Promise<Uint8Array> =>
	new Uint8Array(
		await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
	);

export const sha256Hex = async (value: string): Promise<string> =>
	Array.from(await sha256Bytes(value), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");

export const pkceS256Challenge = async (
	codeVerifier: string,
): Promise<string> => encodeBase64Url(await sha256Bytes(codeVerifier));
