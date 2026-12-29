import { describe, expect, it } from "vitest";
import { encodeBase64Url } from "./encoding";
import {
	verifyOpenIdConnectIdToken,
	type JsonWebKeySet,
} from "./OpenIdConnectIdToken";

const issuer = "https://idp.example.com";
const clientId = "facilitator-client";
const nowSeconds = 1_800_000_000;
const encoder = new TextEncoder();

type Signer = {
	jwk: JsonWebKey;
	privateKey: CryptoKey;
	alg: "RS256" | "ES256";
};

const generateRsaSigner = async (
	kid: string,
): Promise<Signer & { kid: string }> => {
	const pair = await crypto.subtle.generateKey(
		{
			name: "RSASSA-PKCS1-v1_5",
			modulusLength: 2048,
			publicExponent: new Uint8Array([1, 0, 1]),
			hash: "SHA-256",
		},
		true,
		["sign", "verify"],
	);
	return {
		kid,
		alg: "RS256",
		privateKey: pair.privateKey,
		jwk: {
			...(await crypto.subtle.exportKey("jwk", pair.publicKey)),
			kid,
			use: "sig",
		},
	};
};

const sharedRsaSigner = generateRsaSigner("rsa-1");
const attackerRsaSigner = generateRsaSigner("rsa-1");
const rsaSigner = (kid: string) => {
	if (kid !== "rsa-1") throw new Error(`unexpected kid: ${kid}`);
	return sharedRsaSigner;
};

const ecSigner = async (kid: string): Promise<Signer & { kid: string }> => {
	const pair = await crypto.subtle.generateKey(
		{ name: "ECDSA", namedCurve: "P-256" },
		true,
		["sign", "verify"],
	);
	return {
		kid,
		alg: "ES256",
		privateKey: pair.privateKey,
		jwk: {
			...(await crypto.subtle.exportKey("jwk", pair.publicKey)),
			kid,
			use: "sig",
		},
	};
};

const signToken = async (
	signer: Signer,
	header: Record<string, unknown>,
	payload: Record<string, unknown>,
) => {
	const encodedHeader = encodeBase64Url(encoder.encode(JSON.stringify(header)));
	const encodedPayload = encodeBase64Url(
		encoder.encode(JSON.stringify(payload)),
	);
	const signingInput = `${encodedHeader}.${encodedPayload}`;
	const signature = await crypto.subtle.sign(
		signer.alg === "RS256"
			? { name: "RSASSA-PKCS1-v1_5" }
			: { name: "ECDSA", hash: "SHA-256" },
		signer.privateKey,
		encoder.encode(signingInput),
	);
	return `${signingInput}.${encodeBase64Url(new Uint8Array(signature))}`;
};

const validPayload = (overrides: Record<string, unknown> = {}) => ({
	iss: issuer,
	aud: clientId,
	sub: "subject-1",
	exp: nowSeconds + 300,
	iat: nowSeconds,
	nonce: "nonce-1",
	email: "user@example.com",
	email_verified: true,
	...overrides,
});

describe("verifyOpenIdConnectIdToken", () => {
	it("accepts an RS256 token and returns its claims", async () => {
		const signer = await rsaSigner("rsa-1");
		const token = await signToken(
			signer,
			{ alg: "RS256", kid: "rsa-1" },
			validPayload(),
		);
		await expect(
			verifyOpenIdConnectIdToken({
				idToken: token,
				jwks: { keys: [signer.jwk] },
				issuer,
				clientId,
				nowSeconds,
			}),
		).resolves.toEqual({
			ok: true,
			claims: {
				subject: "subject-1",
				email: "user@example.com",
				emailVerified: true,
				nonce: "nonce-1",
			},
		});
	});

	it("accepts an ES256 token when audience is a list", async () => {
		const signer = await ecSigner("ec-1");
		const token = await signToken(
			signer,
			{ alg: "ES256", kid: "ec-1" },
			validPayload({ aud: [clientId, "other"] }),
		);
		const result = await verifyOpenIdConnectIdToken({
			idToken: token,
			jwks: { keys: [signer.jwk] },
			issuer,
			clientId,
			nowSeconds,
		});
		expect(result.ok).toBe(true);
	});

	it.each([
		{
			name: "a payload altered after signing",
			reason: "badSignature",
			token: (token: string) => {
				const [header = "", , signature = ""] = token.split(".");
				const forged = encodeBase64Url(
					encoder.encode(JSON.stringify(validPayload({ sub: "admin" }))),
				);
				return `${header}.${forged}.${signature}`;
			},
		},
		{
			name: "an unsigned alg none token",
			reason: "unsupportedAlgorithm",
			token: () => "eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.",
		},
		{
			name: "an HS256 token",
			reason: "unsupportedAlgorithm",
			token: () => "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln",
		},
		{
			name: "an algorithm name that is an object property",
			reason: "unsupportedAlgorithm",
			token: () => "eyJhbGciOiJjb25zdHJ1Y3RvciJ9.eyJzdWIiOiJ4In0.c2ln",
		},
		{
			name: "a token with two segments",
			reason: "malformedToken",
			token: () => "a.b",
		},
	])("rejects $name", async (row) => {
		const signer = await rsaSigner("rsa-1");
		const token = await signToken(
			signer,
			{ alg: "RS256", kid: "rsa-1" },
			validPayload(),
		);
		await expect(
			verifyOpenIdConnectIdToken({
				idToken: row.token(token),
				jwks: { keys: [signer.jwk] },
				issuer,
				clientId,
				nowSeconds,
			}),
		).resolves.toEqual({ ok: false, reason: row.reason });
	});

	it.each([
		{ name: "an unknown kid", kid: "rsa-2", reason: "unknownKey" },
		{
			name: "a kid naming an EC key for an RS256 token",
			kid: "ec-1",
			reason: "unknownKey",
		},
	])("rejects $name", async (row) => {
		const rsa = await rsaSigner("rsa-1");
		const ec = await ecSigner("ec-1");
		const token = await signToken(
			rsa,
			{ alg: "RS256", kid: row.kid },
			validPayload(),
		);
		await expect(
			verifyOpenIdConnectIdToken({
				idToken: token,
				jwks: { keys: [ec.jwk] },
				issuer,
				clientId,
				nowSeconds,
			}),
		).resolves.toEqual({ ok: false, reason: row.reason });
	});

	it("rejects a token signed by a key that is not in the JWKS", async () => {
		const trusted = await rsaSigner("rsa-1");
		const attacker = await attackerRsaSigner;
		const token = await signToken(
			attacker,
			{ alg: "RS256", kid: "rsa-1" },
			validPayload(),
		);
		await expect(
			verifyOpenIdConnectIdToken({
				idToken: token,
				jwks: { keys: [trusted.jwk] },
				issuer,
				clientId,
				nowSeconds,
			}),
		).resolves.toEqual({ ok: false, reason: "badSignature" });
	});

	it.each([
		{
			name: "another issuer",
			payload: { iss: "https://other.example.com" },
			reason: "wrongIssuer",
		},
		{
			name: "another audience",
			payload: { aud: "someone-else" },
			reason: "wrongAudience",
		},
		{
			name: "an expired token",
			payload: { exp: nowSeconds - 120 },
			reason: "expired",
		},
		{
			name: "a missing expiry",
			payload: { exp: undefined },
			reason: "missingClaim",
		},
		{
			name: "a missing subject",
			payload: { sub: undefined },
			reason: "missingClaim",
		},
		{
			name: "a not-yet-valid token",
			payload: { nbf: nowSeconds + 300 },
			reason: "notYetValid",
		},
	])("rejects $name", async (row) => {
		const signer = await ecSigner("ec-1");
		const token = await signToken(
			signer,
			{ alg: "ES256", kid: "ec-1" },
			{ ...validPayload(), ...row.payload },
		);
		await expect(
			verifyOpenIdConnectIdToken({
				idToken: token,
				jwks: { keys: [signer.jwk] } as JsonWebKeySet,
				issuer,
				clientId,
				nowSeconds,
			}),
		).resolves.toEqual({ ok: false, reason: row.reason });
	});
});
