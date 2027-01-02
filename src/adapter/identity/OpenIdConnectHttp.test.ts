import { describe, expect, it } from "vitest";
import {
	createOpenIdConnectGateway,
	OpenIdConnectProtocolError,
	type FetchFunction,
} from "./OpenIdConnectHttp";

const issuer = "https://idp.example.com";
const discoveryDocument = {
	issuer,
	authorization_endpoint: "https://idp.example.com/authorize",
	token_endpoint: "https://idp.example.com/token",
	jwks_uri: "https://idp.example.com/jwks",
};

const recordingFetch = (responses: Record<string, Response>) => {
	const calls: { url: string; init: RequestInit }[] = [];
	const fetchFunction: FetchFunction = async (url, init) => {
		calls.push({ url, init });
		const response = responses[url];
		if (!response) throw new Error(`unexpected request to ${url}`);
		return response;
	};
	return { calls, fetchFunction };
};

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

describe("createOpenIdConnectGateway", () => {
	it("reads the discovery document and returns the three endpoints", async () => {
		const { calls, fetchFunction } = recordingFetch({
			"https://idp.example.com/.well-known/openid-configuration":
				json(discoveryDocument),
		});
		const gateway = createOpenIdConnectGateway(fetchFunction);
		await expect(gateway.discover(issuer)).resolves.toEqual({
			authorizationEndpoint: "https://idp.example.com/authorize",
			tokenEndpoint: "https://idp.example.com/token",
			jwksUri: "https://idp.example.com/jwks",
		});
		expect(calls[0]?.init.redirect).toBe("error");
		expect(calls[0]?.init.method).toBe("GET");
	});

	it.each([
		{
			name: "an issuer that does not match the configured one",
			document: { ...discoveryDocument, issuer: "https://evil.example.com" },
		},
		{
			name: "a token endpoint on a private address",
			document: {
				...discoveryDocument,
				token_endpoint: "https://10.1.2.3/token",
			},
		},
		{
			name: "a JWKS URI that is plain http",
			document: {
				...discoveryDocument,
				jwks_uri: "http://idp.example.com/jwks",
			},
		},
		{
			name: "a missing authorization endpoint",
			document: { ...discoveryDocument, authorization_endpoint: undefined },
		},
	])("refuses discovery with $name", async (row) => {
		const gateway = createOpenIdConnectGateway(
			recordingFetch({
				"https://idp.example.com/.well-known/openid-configuration": json(
					row.document,
				),
			}).fetchFunction,
		);
		await expect(gateway.discover(issuer)).rejects.toBeInstanceOf(
			OpenIdConnectProtocolError,
		);
	});

	it("reports a failing discovery status instead of returning endpoints", async () => {
		const gateway = createOpenIdConnectGateway(
			recordingFetch({
				"https://idp.example.com/.well-known/openid-configuration": json(
					{},
					503,
				),
			}).fetchFunction,
		);
		await expect(gateway.discover(issuer)).rejects.toMatchObject({
			step: "discovery",
			status: 503,
		});
	});

	it("posts the authorization code exchange as form data and returns the ID token", async () => {
		const { calls, fetchFunction } = recordingFetch({
			"https://idp.example.com/token": json({ id_token: "header.payload.sig" }),
		});
		const gateway = createOpenIdConnectGateway(fetchFunction);
		await expect(
			gateway.exchangeCode({
				tokenEndpoint: "https://idp.example.com/token",
				code: "code-1",
				codeVerifier: "verifier-1",
				clientId: "client-1",
				clientSecret: "secret-1",
				redirectUri: "https://facilitator.example.com/sso/oidc/callback",
			}),
		).resolves.toEqual({ idToken: "header.payload.sig" });
		const call = calls[0];
		expect(call?.init.method).toBe("POST");
		expect(call?.init.redirect).toBe("error");
		const body = new URLSearchParams(String(call?.init.body));
		expect(Object.fromEntries(body.entries())).toEqual({
			grant_type: "authorization_code",
			code: "code-1",
			redirect_uri: "https://facilitator.example.com/sso/oidc/callback",
			client_id: "client-1",
			client_secret: "secret-1",
			code_verifier: "verifier-1",
		});
	});

	it("fails the exchange when the response has no ID token", async () => {
		const gateway = createOpenIdConnectGateway(
			recordingFetch({
				"https://idp.example.com/token": json({ access_token: "a" }),
			}).fetchFunction,
		);
		await expect(
			gateway.exchangeCode({
				tokenEndpoint: "https://idp.example.com/token",
				code: "c",
				codeVerifier: "v",
				clientId: "client",
				clientSecret: "s",
				redirectUri: "https://facilitator.example.com/cb",
			}),
		).rejects.toMatchObject({ step: "tokenExchange" });
	});
});
