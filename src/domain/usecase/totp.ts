import { secureEquals } from "./secureEquals";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const stepSeconds = 30;
const digitCount = 6;
const window = 1;

export function base32Encode(bytes: Uint8Array): string {
	let bits = 0;
	let value = 0;
	let output = "";
	for (const byte of bytes) {
		value = (value << 8) | byte;
		bits += 8;
		while (bits >= 5) {
			output += alphabet[(value >>> (bits - 5)) & 31];
			bits -= 5;
		}
	}
	if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
	return output;
}

export function base32Decode(text: string): Uint8Array {
	let bits = 0;
	let value = 0;
	const output: number[] = [];
	for (const character of text) {
		const index = alphabet.indexOf(character);
		if (index < 0) throw new Error("invalid base32 character");
		value = (value << 5) | index;
		bits += 5;
		if (bits >= 8) {
			output.push((value >>> (bits - 8)) & 255);
			bits -= 8;
		}
	}
	return Uint8Array.from(output);
}

export function totpTimeStep(nowIso: string): number {
	return Math.floor(Date.parse(nowIso) / 1000 / stepSeconds);
}

export async function totpCode(
	secret: Uint8Array,
	timeStep: number,
): Promise<string> {
	const counter = new Uint8Array(8);
	new DataView(counter.buffer).setBigUint64(0, BigInt(timeStep));
	const key = await crypto.subtle.importKey(
		"raw",
		secret as BufferSource,
		{ name: "HMAC", hash: "SHA-1" },
		false,
		["sign"],
	);
	const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
	const offset = digest[digest.length - 1] & 15;
	const binary =
		((digest[offset] & 127) << 24) |
		(digest[offset + 1] << 16) |
		(digest[offset + 2] << 8) |
		digest[offset + 3];
	return String(binary % 10 ** digitCount).padStart(digitCount, "0");
}

export async function matchTotpStep(input: {
	secret: Uint8Array;
	code: string;
	timeStep: number;
	lastUsedTimeStep: number | null;
}): Promise<number | null> {
	if (!/^\d{6}$/.test(input.code)) return null;
	for (let offset = -window; offset <= window; offset += 1) {
		const step = input.timeStep + offset;
		if (input.lastUsedTimeStep !== null && step <= input.lastUsedTimeStep)
			continue;
		if (secureEquals(await totpCode(input.secret, step), input.code))
			return step;
	}
	return null;
}

export function otpAuthUri(input: {
	issuer: string;
	accountName: string;
	secretBase32: string;
}): string {
	const label = encodeURIComponent(`${input.issuer}:${input.accountName}`);
	const query = new URLSearchParams({
		secret: input.secretBase32,
		issuer: input.issuer,
	});
	return `otpauth://totp/${label}?${query.toString()}`;
}
