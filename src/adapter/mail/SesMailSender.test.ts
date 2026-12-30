import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { amzDateOf, SesMailSender } from "./SesMailSender";

const message = {
	to: "owner@example.com",
	subject: "確認コード",
	text: "確認コードは 123456 です。",
};
const now = new Date("2026-01-02T03:04:05.678Z");
const region = "ap-northeast-1";
const accessKeyId = "test-ses-access-id";
const secretAccessKey = "example-secret-access-key";

const recordingFetch = (
	status: number,
	headers: Record<string, string> = {},
	responseBody = "{}",
) => {
	const calls: { url: string; init: RequestInit | undefined }[] = [];
	const fetchStub = (async (
		url: string | URL | Request,
		init?: RequestInit,
	) => {
		calls.push({ url: String(url), init });
		return new Response(responseBody, { status, headers });
	}) as typeof fetch;
	return { fetchStub, calls };
};

// The expected signature is computed with node:crypto, independently of the
// Web Crypto code under test, from the AWS Signature Version 4 definition.
const expectedAuthorization = (body: string) => {
	const amzDate = "20260102T030405Z";
	const dateStamp = "20260102";
	const scope = `${dateStamp}/${region}/ses/aws4_request`;
	const host = `email.${region}.amazonaws.com`;
	const sha = (text: string) => createHash("sha256").update(text).digest("hex");
	const canonicalRequest = [
		"POST",
		"/v2/email/outbound-emails",
		"",
		"content-type:application/json",
		`host:${host}`,
		`x-amz-date:${amzDate}`,
		"",
		"content-type;host;x-amz-date",
		sha(body),
	].join("\n");
	const stringToSign = [
		"AWS4-HMAC-SHA256",
		amzDate,
		scope,
		sha(canonicalRequest),
	].join("\n");
	const hmac = (key: string | Buffer, text: string) =>
		createHmac("sha256", key).update(text).digest();
	const signingKey = hmac(
		hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), region), "ses"),
		"aws4_request",
	);
	const signature = createHmac("sha256", signingKey)
		.update(stringToSign)
		.digest("hex");
	return `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=content-type;host;x-amz-date, Signature=${signature}`;
};

const senderWith = (fetchStub: typeof fetch) =>
	new SesMailSender({
		fetch: fetchStub,
		region,
		accessKeyId,
		secretAccessKey,
		fromAddress: "no-reply@example.com",
		now: () => now,
	});

describe("SesMailSender", () => {
	it("posts the SESv2 SendEmail request with a SigV4 signature", async () => {
		const { fetchStub, calls } = recordingFetch(200);
		await senderWith(fetchStub).send(message);

		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe(
			"https://email.ap-northeast-1.amazonaws.com/v2/email/outbound-emails",
		);
		expect(calls[0]?.init?.method).toBe("POST");
		const body = String(calls[0]?.init?.body);
		expect(JSON.parse(body)).toEqual({
			FromEmailAddress: "no-reply@example.com",
			Destination: { ToAddresses: ["owner@example.com"] },
			Content: {
				Simple: {
					Subject: { Data: "確認コード", Charset: "UTF-8" },
					Body: {
						Text: { Data: "確認コードは 123456 です。", Charset: "UTF-8" },
					},
				},
			},
		});
		expect(calls[0]?.init?.headers).toEqual({
			"content-type": "application/json",
			"x-amz-date": "20260102T030405Z",
			authorization: expectedAuthorization(body),
		});
	});

	it("resolves when SES accepts the message", async () => {
		const { fetchStub } = recordingFetch(200);
		await expect(senderWith(fetchStub).send(message)).resolves.toBeUndefined();
	});

	it.each([
		{
			name: "records the status and the SES error type",
			status: 400,
			headers: { "x-amzn-errortype": "MessageRejected:http://internal/" },
			expected: "SES mail sending failed with status 400 (MessageRejected)",
		},
		{
			name: "records the status when no error type is returned",
			status: 500,
			headers: {},
			expected: "SES mail sending failed with status 500 (unknownErrorType)",
		},
	])("$name", async ({ status, headers, expected }) => {
		const { fetchStub } = recordingFetch(status, headers);
		const failure = senderWith(fetchStub).send(message);
		await expect(failure).rejects.toThrow(expected);
		await expect(failure).rejects.not.toThrow(secretAccessKey);
		await expect(failure).rejects.not.toThrow(accessKeyId);
	});

	it("formats the signing timestamp in UTC without separators", () => {
		expect(amzDateOf(new Date("2026-01-02T03:04:05.678Z"))).toBe(
			"20260102T030405Z",
		);
	});
});
