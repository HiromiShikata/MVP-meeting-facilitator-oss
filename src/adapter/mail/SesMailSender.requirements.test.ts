import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SesMailSender } from "./SesMailSender";

// Independent AWS Signature Version 4 calculator, written from the AWS
// signing procedure. It does not call the product's signing code.
type SigV4Input = {
	method: string;
	path: string;
	query: string;
	headers: Record<string, string>;
	signedHeaders: string[];
	body: string;
	amzDate: string;
	date: string;
	region: string;
	service: string;
	secretAccessKey: string;
};

const sha256Hex = (text: string): string =>
	createHash("sha256").update(text, "utf8").digest("hex");

const hmacBytes = (key: Buffer | string, text: string): Buffer =>
	createHmac("sha256", key).update(text, "utf8").digest();

const sigV4Signature = (input: SigV4Input): string => {
	const canonicalHeaders = input.signedHeaders
		.map((name) => `${name}:${input.headers[name].trim()}\n`)
		.join("");
	const canonicalRequest = [
		input.method,
		input.path,
		input.query,
		canonicalHeaders,
		input.signedHeaders.join(";"),
		sha256Hex(input.body),
	].join("\n");
	const credentialScope = [
		input.date,
		input.region,
		input.service,
		"aws4_request",
	].join("/");
	const stringToSign = [
		"AWS4-HMAC-SHA256",
		input.amzDate,
		credentialScope,
		sha256Hex(canonicalRequest),
	].join("\n");
	const kDate = hmacBytes(`AWS4${input.secretAccessKey}`, input.date);
	const kRegion = hmacBytes(kDate, input.region);
	const kService = hmacBytes(kRegion, input.service);
	const kSigning = hmacBytes(kService, "aws4_request");
	return createHmac("sha256", kSigning)
		.update(stringToSign, "utf8")
		.digest("hex");
};

describe("SigV4 calculator used as the oracle", () => {
	it.each([
		{
			name: "AWS documented ListUsers example",
			input: {
				method: "GET",
				path: "/",
				query: "Action=ListUsers&Version=2010-05-08",
				headers: {
					"content-type": "application/x-www-form-urlencoded; charset=utf-8",
					host: "iam.amazonaws.com",
					"x-amz-date": "20150830T123600Z",
				},
				signedHeaders: ["content-type", "host", "x-amz-date"],
				body: "",
				amzDate: "20150830T123600Z",
				date: "20150830",
				region: "us-east-1",
				service: "iam",
				secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
			},
			expected:
				"5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7",
		},
	])("reproduces the $name signature from AWS", ({ input, expected }) => {
		expect(sigV4Signature(input)).toBe(expected);
	});
});

const region = "ap-northeast-1";
const accessKeyId = "AKIDFAKEFAKEFAKE0001";
const secretAccessKey = "FAKESECRETFAKESECRETFAKESECRET0000000001";
const fromAddress = "sender@example.com";
const fixedNow = new Date("2026-01-02T03:04:05.000Z");
const amzDate = "20260102T030405Z";
const dateStamp = "20260102";
const endpointUrl = `https://email.${region}.amazonaws.com/v2/email/outbound-emails`;

type CapturedRequest = {
	url: string;
	method: string;
	headers: Record<string, string>;
	body: string;
};

const createSender = (
	respond: () => Response,
): { sender: SesMailSender; captured: CapturedRequest[] } => {
	const captured: CapturedRequest[] = [];
	const fakeFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
		const headers: Record<string, string> = {};
		new Headers(init?.headers).forEach((value, name) => {
			headers[name.toLowerCase()] = value;
		});
		captured.push({
			url: String(url),
			method: init?.method ?? "GET",
			headers,
			body: String(init?.body ?? ""),
		});
		return respond();
	}) as typeof fetch;
	const sender = new SesMailSender({
		fetch: fakeFetch,
		region,
		accessKeyId,
		secretAccessKey,
		fromAddress,
		now: () => fixedNow,
	});
	return { sender, captured };
};

const okResponse = () =>
	new Response(JSON.stringify({ MessageId: "message-1" }), { status: 200 });

const subject = "申込みの確認コード";
const bodyText = "確認コードは 123456 です。\n有効期限は 10 分です。";
const to = "member@example.com";

describe("SesMailSender sends through SES API v2 SendEmail", () => {
	it("POSTs the message to the regional SES v2 outbound-emails endpoint", async () => {
		const { sender, captured } = createSender(okResponse);
		await sender.send({ to, subject, text: bodyText });
		expect(captured).toHaveLength(1);
		expect(captured[0].method).toBe("POST");
		expect(captured[0].url).toBe(endpointUrl);
	});

	it("sends the Japanese subject and body intact in the SES v2 request fields", async () => {
		const { sender, captured } = createSender(okResponse);
		await sender.send({ to, subject, text: bodyText });
		const payload = JSON.parse(captured[0].body);
		expect(payload.FromEmailAddress).toBe(fromAddress);
		expect(payload.Destination.ToAddresses).toEqual([to]);
		expect(payload.Content.Simple.Subject.Data).toBe(subject);
		expect(payload.Content.Simple.Body.Text.Data).toBe(bodyText);
	});

	it("signs the request so that an independent SigV4 calculation matches the Authorization header", async () => {
		const { sender, captured } = createSender(okResponse);
		await sender.send({ to, subject, text: bodyText });
		const request = captured[0];
		expect(request.headers["x-amz-date"]).toBe(amzDate);

		const authorization = request.headers.authorization;
		const credential = /Credential=([^,]+)/.exec(authorization)?.[1] ?? "";
		const signedHeadersText =
			/SignedHeaders=([^,]+)/.exec(authorization)?.[1] ?? "";
		const signature = /Signature=([0-9a-f]+)/.exec(authorization)?.[1] ?? "";
		expect(credential).toBe(
			`${accessKeyId}/${dateStamp}/${region}/ses/aws4_request`,
		);
		const signedHeaders = signedHeadersText.split(";");
		expect(signedHeaders).toContain("host");
		expect(signedHeaders).toContain("x-amz-date");

		const url = new URL(request.url);
		const headers = { ...request.headers, host: url.host };
		expect(
			sigV4Signature({
				method: request.method,
				path: url.pathname,
				query: url.search.replace(/^\?/, ""),
				headers,
				signedHeaders,
				body: request.body,
				amzDate,
				date: dateStamp,
				region,
				service: "ses",
				secretAccessKey,
			}),
		).toBe(signature);
	});

	it("reports the HTTP status and the SES error type when SES rejects the message, without the keys", async () => {
		const { sender } = createSender(
			() =>
				new Response(
					JSON.stringify({ message: "Email address is not verified." }),
					{
						status: 400,
						headers: { "x-amzn-errortype": "MessageRejected" },
					},
				),
		);
		const error = await sender
			.send({ to, subject, text: bodyText })
			.then(() => null)
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(Error);
		const message = (error as Error).message;
		expect(message).toContain("400");
		expect(message).toContain("MessageRejected");
		expect(message).not.toContain(secretAccessKey);
		expect(message).not.toContain(accessKeyId);
	});
});
