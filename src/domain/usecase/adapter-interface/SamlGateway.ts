export interface SamlGateway {
	buildAuthnRequestUrl(input: {
		ssoUrl: string;
		requestId: string;
		issuer: string;
		acsUrl: string;
		relayState: string;
		issuedAtIso: string;
	}): Promise<string>;
	buildServiceProviderMetadata(input: {
		entityId: string;
		acsUrl: string;
	}): string;
	verifyResponse(input: {
		samlResponseBase64: string;
		identityProviderEntityId: string;
		certificatePem: string;
		audience: string;
		acsUrl: string;
		expectedRequestId: string;
		nowIso: string;
	}): Promise<
		| { ok: true; assertionId: string; email: string; notOnOrAfterIso: string }
		| {
				ok: false;
				reason:
					| "documentInvalid"
					| "signatureInvalid"
					| "issuerMismatch"
					| "audienceMismatch"
					| "recipientMismatch"
					| "requestMismatch"
					| "expired";
		  }
	>;
}
