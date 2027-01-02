import type { InterviewTokenCrypto } from "../../domain/usecase/adapter-interface/InterviewTokenCrypto";

const encoder = new TextEncoder();

const toBase64Url = (buffer: ArrayBuffer): string => {
	let binary = "";
	for (const byte of new Uint8Array(buffer))
		binary += String.fromCharCode(byte);
	return btoa(binary)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
};

// The interview token is an HMAC-SHA-256 of the booking id under the server secret.
// Only hash(token) is stored; the token itself is never persisted.
export class WebCryptoInterviewTokenCrypto implements InterviewTokenCrypto {
	private keyPromise: Promise<CryptoKey> | null = null;

	constructor(private readonly secret: string) {
		if (secret.length === 0)
			throw new Error("interview token secret must not be empty");
	}

	private key(): Promise<CryptoKey> {
		this.keyPromise ??= crypto.subtle.importKey(
			"raw",
			encoder.encode(this.secret),
			{ name: "HMAC", hash: "SHA-256" },
			false,
			["sign"],
		);
		return this.keyPromise;
	}

	async signBookingId(bookingId: string): Promise<string> {
		const signature = await crypto.subtle.sign(
			"HMAC",
			await this.key(),
			encoder.encode(bookingId),
		);
		return toBase64Url(signature);
	}

	async hash(value: string): Promise<string> {
		const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
		return toBase64Url(digest);
	}
}
