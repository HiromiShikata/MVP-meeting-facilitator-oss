export type SecretCipher = {
	encrypt(plaintext: string, associatedData: string): Promise<string>;
	decrypt(ciphertext: string, associatedData: string): Promise<string | null>;
};

export type OpenIdConnectMetadata = {
	authorizationEndpoint: string;
	tokenEndpoint: string;
	jwksUri: string;
};

export type OpenIdConnectIdTokenRejection =
	| "malformedToken"
	| "unsupportedAlgorithm"
	| "unknownKey"
	| "badSignature"
	| "wrongIssuer"
	| "wrongAudience"
	| "expired"
	| "notYetValid"
	| "missingClaim";

export type OpenIdConnectIdTokenClaims = {
	subject: string;
	email: string | null;
	emailVerified: boolean;
	nonce: string | null;
};

export type OpenIdConnectIdTokenVerification =
	| { ok: true; claims: OpenIdConnectIdTokenClaims }
	| { ok: false; reason: OpenIdConnectIdTokenRejection };

export type OpenIdConnectGateway = {
	discover(issuer: string): Promise<OpenIdConnectMetadata>;
	exchangeCode(input: {
		tokenEndpoint: string;
		code: string;
		codeVerifier: string;
		clientId: string;
		clientSecret: string;
		redirectUri: string;
	}): Promise<{ idToken: string }>;
	verifyIdToken(input: {
		idToken: string;
		jwksUri: string;
		issuer: string;
		clientId: string;
		nowSeconds: number;
	}): Promise<OpenIdConnectIdTokenVerification>;
};
