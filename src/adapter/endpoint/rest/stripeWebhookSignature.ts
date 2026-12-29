const DEFAULT_TOLERANCE_SECONDS = 300;
const encoder = new TextEncoder();

const toHex = (buffer: ArrayBuffer) =>
	[...new Uint8Array(buffer)]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");

const equalsConstantTime = (left: string, right: string) => {
	if (left.length !== right.length) return false;
	let difference = 0;
	for (let index = 0; index < left.length; index += 1)
		difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
	return difference === 0;
};

export async function verifyStripeWebhookSignature(input: {
	header: string | null;
	rawBody: string;
	secret: string;
	nowSeconds: number;
	toleranceSeconds?: number;
}): Promise<boolean> {
	if (input.header === null) return false;
	let timestamp: string | null = null;
	const signatures: string[] = [];
	for (const part of input.header.split(",")) {
		const separator = part.indexOf("=");
		if (separator < 0) continue;
		const key = part.slice(0, separator).trim();
		const value = part.slice(separator + 1).trim();
		if (key === "t") timestamp = value;
		if (key === "v1") signatures.push(value);
	}
	if (timestamp === null || !/^\d+$/.test(timestamp) || signatures.length === 0)
		return false;
	const signedAt = Number(timestamp);
	const tolerance = input.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
	if (Math.abs(input.nowSeconds - signedAt) > tolerance) return false;
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(input.secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const mac = await crypto.subtle.sign(
		"HMAC",
		key,
		encoder.encode(`${timestamp}.${input.rawBody}`),
	);
	const expected = toHex(mac);
	return signatures.reduce(
		(matched, signature) => equalsConstantTime(signature, expected) || matched,
		false,
	);
}
