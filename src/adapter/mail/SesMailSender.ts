import type { MailSender } from "../../domain/usecase/adapter-interface/MailSender";

const SES_SERVICE_NAME = "ses";
const SEND_PATH = "/v2/email/outbound-emails";

const encoder = new TextEncoder();

const toHex = (buffer: ArrayBuffer): string =>
	[...new Uint8Array(buffer)]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");

const sha256Hex = async (text: string): Promise<string> =>
	toHex(await crypto.subtle.digest("SHA-256", encoder.encode(text)));

const hmac = async (key: ArrayBuffer, text: string) => {
	const cryptoKey = await crypto.subtle.importKey(
		"raw",
		key,
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(text));
};

// AWS Signature Version 4 timestamps are UTC: 20260101T000000Z.
export const amzDateOf = (now: Date): string =>
	now.toISOString().replace(/[:-]|\.\d{3}/g, "");

export class SesMailSender implements MailSender {
	constructor(
		private readonly options: {
			fetch: typeof fetch;
			region: string;
			accessKeyId: string;
			secretAccessKey: string;
			fromAddress: string;
			now: () => Date;
		},
	) {}

	async send(message: { to: string; subject: string; text: string }) {
		const host = `email.${this.options.region}.amazonaws.com`;
		const body = JSON.stringify({
			FromEmailAddress: this.options.fromAddress,
			Destination: { ToAddresses: [message.to] },
			Content: {
				Simple: {
					Subject: { Data: message.subject, Charset: "UTF-8" },
					Body: { Text: { Data: message.text, Charset: "UTF-8" } },
				},
			},
		});
		const amzDate = amzDateOf(this.options.now());
		const authorization = await this.authorizationFor({
			host,
			amzDate,
			body,
		});
		const response = await this.options.fetch(`https://${host}${SEND_PATH}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-amz-date": amzDate,
				authorization,
			},
			body,
		});
		if (!response.ok) {
			const errorType =
				response.headers.get("x-amzn-errortype") ?? "unknownErrorType";
			throw new Error(
				`SES mail sending failed with status ${response.status} (${errorType.split(":")[0]})`,
			);
		}
	}

	private async authorizationFor({
		host,
		amzDate,
		body,
	}: {
		host: string;
		amzDate: string;
		body: string;
	}): Promise<string> {
		const dateStamp = amzDate.slice(0, 8);
		const credentialScope = `${dateStamp}/${this.options.region}/${SES_SERVICE_NAME}/aws4_request`;
		const signedHeaders = "content-type;host;x-amz-date";
		const canonicalRequest = [
			"POST",
			SEND_PATH,
			"",
			`content-type:application/json`,
			`host:${host}`,
			`x-amz-date:${amzDate}`,
			"",
			signedHeaders,
			await sha256Hex(body),
		].join("\n");
		const stringToSign = [
			"AWS4-HMAC-SHA256",
			amzDate,
			credentialScope,
			await sha256Hex(canonicalRequest),
		].join("\n");
		const dateKey = await hmac(
			encoder.encode(`AWS4${this.options.secretAccessKey}`)
				.buffer as ArrayBuffer,
			dateStamp,
		);
		const regionKey = await hmac(dateKey, this.options.region);
		const serviceKey = await hmac(regionKey, SES_SERVICE_NAME);
		const signingKey = await hmac(serviceKey, "aws4_request");
		const signature = toHex(await hmac(signingKey, stringToSign));
		return `AWS4-HMAC-SHA256 Credential=${this.options.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
	}
}
