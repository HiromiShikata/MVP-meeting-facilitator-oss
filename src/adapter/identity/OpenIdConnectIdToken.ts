import type {
	OpenIdConnectIdTokenRejection,
	OpenIdConnectIdTokenVerification,
} from "../../domain/usecase/adapter-interface/identityPorts";
import { decodeBase64Url } from "./encoding";

export type JsonWebKeyWithId = JsonWebKey & { kid?: string };
export type JsonWebKeySet = { keys: JsonWebKeyWithId[] };

const CLOCK_SKEW_SECONDS = 60;

type SigningAlgorithm = {
	importParameters: RsaHashedImportParams | EcKeyImportParams;
	verifyParameters: AlgorithmIdentifier | RsaPssParams | EcdsaParams;
	keyType: "RSA" | "EC";
	curve?: "P-256";
};

const SIGNING_ALGORITHMS: Record<string, SigningAlgorithm> = {
	RS256: {
		importParameters: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
		verifyParameters: { name: "RSASSA-PKCS1-v1_5" },
		keyType: "RSA",
	},
	ES256: {
		importParameters: { name: "ECDSA", namedCurve: "P-256" },
		verifyParameters: { name: "ECDSA", hash: "SHA-256" },
		keyType: "EC",
		curve: "P-256",
	},
};

const decodeJsonSegment = (segment: string): Record<string, unknown> | null => {
	try {
		const parsed: unknown = JSON.parse(
			new TextDecoder().decode(decodeBase64Url(segment)),
		);
		return typeof parsed === "object" &&
			parsed !== null &&
			!Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
};

const selectKey = (
	jwks: JsonWebKeySet,
	kid: string | undefined,
	algorithm: SigningAlgorithm,
): JsonWebKeyWithId | null => {
	const candidates = jwks.keys.filter(
		(key) =>
			key.kty === algorithm.keyType &&
			(key.use === undefined || key.use === "sig") &&
			(algorithm.curve === undefined || key.crv === algorithm.curve) &&
			(kid === undefined ? true : key.kid === kid),
	);
	return candidates.length === 1 ? (candidates[0] ?? null) : null;
};

export async function verifyOpenIdConnectIdToken(input: {
	idToken: string;
	jwks: JsonWebKeySet;
	issuer: string;
	clientId: string;
	nowSeconds: number;
}): Promise<OpenIdConnectIdTokenVerification> {
	const reject = (
		reason: OpenIdConnectIdTokenRejection,
	): OpenIdConnectIdTokenVerification => ({ ok: false, reason });
	const segments = input.idToken.split(".");
	if (segments.length !== 3) return reject("malformedToken");
	const [encodedHeader = "", encodedPayload = "", encodedSignature = ""] =
		segments;
	const header = decodeJsonSegment(encodedHeader);
	const payload = decodeJsonSegment(encodedPayload);
	if (!header || !payload) return reject("malformedToken");

	if (
		typeof header.alg !== "string" ||
		!Object.hasOwn(SIGNING_ALGORITHMS, header.alg)
	)
		return reject("unsupportedAlgorithm");
	const algorithm = SIGNING_ALGORITHMS[header.alg];
	if (!algorithm) return reject("unsupportedAlgorithm");
	const key = selectKey(
		input.jwks,
		typeof header.kid === "string" ? header.kid : undefined,
		algorithm,
	);
	if (!key) return reject("unknownKey");
	const cryptoKey = await crypto.subtle.importKey(
		"jwk",
		key,
		algorithm.importParameters,
		false,
		["verify"],
	);
	const signedBytes = new TextEncoder().encode(
		`${encodedHeader}.${encodedPayload}`,
	);
	let signatureBytes: Uint8Array<ArrayBuffer>;
	try {
		signatureBytes = decodeBase64Url(encodedSignature);
	} catch {
		return reject("malformedToken");
	}
	const valid = await crypto.subtle.verify(
		algorithm.verifyParameters,
		cryptoKey,
		signatureBytes,
		signedBytes,
	);
	if (!valid) return reject("badSignature");

	if (payload.iss !== input.issuer) return reject("wrongIssuer");
	const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
	if (!audiences.includes(input.clientId)) return reject("wrongAudience");
	if (typeof payload.exp !== "number" || typeof payload.sub !== "string")
		return reject("missingClaim");
	if (payload.exp + CLOCK_SKEW_SECONDS <= input.nowSeconds)
		return reject("expired");
	if (
		payload.nbf !== undefined &&
		(typeof payload.nbf !== "number" ||
			payload.nbf - CLOCK_SKEW_SECONDS > input.nowSeconds)
	)
		return reject("notYetValid");

	return {
		ok: true,
		claims: {
			subject: payload.sub,
			email: typeof payload.email === "string" ? payload.email : null,
			emailVerified: payload.email_verified === true,
			nonce: typeof payload.nonce === "string" ? payload.nonce : null,
		},
	};
}
