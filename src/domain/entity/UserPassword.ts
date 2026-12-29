const ITERATIONS = 100_000;
const encoder = new TextEncoder();
function toBase64(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes));
}
function fromBase64(value: string): Uint8Array {
	return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}
export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(password),
		"PBKDF2",
		false,
		["deriveBits"],
	);
	const bits = await crypto.subtle.deriveBits(
		{
			name: "PBKDF2",
			salt: salt as BufferSource,
			iterations: ITERATIONS,
			hash: "SHA-256",
		},
		key,
		256,
	);
	return `pbkdf2_sha256$${ITERATIONS}$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`;
}
export async function verifyPassword(
	password: string,
	stored: string,
): Promise<boolean> {
	const [algorithm, iterationsText, saltText, hashText] = stored.split("$");
	if (
		algorithm !== "pbkdf2_sha256" ||
		!iterationsText ||
		!saltText ||
		!hashText
	)
		return false;
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(password),
		"PBKDF2",
		false,
		["deriveBits"],
	);
	const bits = await crypto.subtle.deriveBits(
		{
			name: "PBKDF2",
			salt: fromBase64(saltText) as BufferSource,
			iterations: Number(iterationsText),
			hash: "SHA-256",
		},
		key,
		256,
	);
	const actual = new Uint8Array(bits);
	const expected = fromBase64(hashText);
	if (actual.length !== expected.length) return false;
	let difference = 0;
	for (let index = 0; index < actual.length; index += 1)
		difference |= actual[index] ^ expected[index];
	return difference === 0;
}
