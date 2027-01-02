import { createSign, generateKeyPairSync, type KeyObject } from "node:crypto";
import { DOMParser } from "@xmldom/xmldom";
import { inflateRawSync } from "node:zlib";
import { SignedXml } from "xml-crypto";
import { describe, expect, it } from "vitest";
import { XmlCryptoSamlGateway } from "./XmlCryptoSamlGateway";

const SAML_PROTOCOL_NS = "urn:oasis:names:tc:SAML:2.0:protocol";
const SAML_ASSERTION_NS = "urn:oasis:names:tc:SAML:2.0:assertion";
const METADATA_NS = "urn:oasis:names:tc:SAML:2.0:metadata";

const IDP_ENTITY_ID = "https://idp.example.test/entity";
const SP_ENTITY_ID = "https://sp.example.test/metadata";
const ACS_URL = "https://facilitator.example.test/sso/acs";
const SSO_URL = "https://idp.example.test/sso";
const REQUEST_ID = "_request-1";
const RESPONSE_ID = "_response-1";
const ASSERTION_ID = "_assertion-1";
const EMAIL = "member@example.test";
const NOW = "2026-12-28T12:00:00.000Z";
const NOT_BEFORE = "2026-12-28T11:55:00.000Z";
const NOT_ON_OR_AFTER = "2026-12-28T12:05:00.000Z";

const RSA_SHA256 = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const RSA_SHA1 = "http://www.w3.org/2000/09/xmldsig#rsa-sha1";
const ECDSA_SHA256 = "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256";
const SHA256 = "http://www.w3.org/2001/04/xmlenc#sha256";
const SHA1 = "http://www.w3.org/2000/09/xmldsig#sha1";
const ENVELOPED = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";
const EXC_C14N = "http://www.w3.org/2001/10/xml-exc-c14n#";

const rsaKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const otherRsaKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const ecKeys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });

const trustedRsaCertPem = rsaKeys.publicKey.export({
	type: "spki",
	format: "pem",
}) as string;
const trustedEcCertPem = ecKeys.publicKey.export({
	type: "spki",
	format: "pem",
}) as string;

class TestEcdsaSha256Signer {
	getSignature(signedInfo: string, privateKey: KeyObject): string {
		return createSign("SHA256")
			.update(signedInfo)
			.sign({ key: privateKey, dsaEncoding: "ieee-p1363" }, "base64");
	}
	getAlgorithmName(): string {
		return ECDSA_SHA256;
	}
}

type AssertionOptions = {
	assertionId?: string;
	issuer?: string;
	email?: string;
	audience?: string;
	recipient?: string;
	inResponseTo?: string;
	notBefore?: string;
	notOnOrAfter?: string;
	advice?: string;
};

const assertionXml = (options: AssertionOptions = {}): string => {
	const notBefore = options.notBefore ?? NOT_BEFORE;
	const notOnOrAfter = options.notOnOrAfter ?? NOT_ON_OR_AFTER;
	return `<saml:Assertion xmlns:saml="${SAML_ASSERTION_NS}" ID="${options.assertionId ?? ASSERTION_ID}" Version="2.0" IssueInstant="${NOT_BEFORE}"><saml:Issuer>${options.issuer ?? IDP_ENTITY_ID}</saml:Issuer><saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">${options.email ?? EMAIL}</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData NotOnOrAfter="${notOnOrAfter}" Recipient="${options.recipient ?? ACS_URL}" InResponseTo="${options.inResponseTo ?? REQUEST_ID}"/></saml:SubjectConfirmation></saml:Subject><saml:Conditions NotBefore="${notBefore}" NotOnOrAfter="${notOnOrAfter}"><saml:AudienceRestriction><saml:Audience>${options.audience ?? SP_ENTITY_ID}</saml:Audience></saml:AudienceRestriction></saml:Conditions>${options.advice ?? ""}<saml:AuthnStatement AuthnInstant="${NOT_BEFORE}"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement></saml:Assertion>`;
};

const responseXml = (
	body: string,
	options: { issuer?: string; inResponseTo?: string; extensions?: string } = {},
): string =>
	`<samlp:Response xmlns:samlp="${SAML_PROTOCOL_NS}" xmlns:saml="${SAML_ASSERTION_NS}" ID="${RESPONSE_ID}" Version="2.0" IssueInstant="${NOT_BEFORE}" Destination="${ACS_URL}" InResponseTo="${options.inResponseTo ?? REQUEST_ID}"><saml:Issuer>${options.issuer ?? IDP_ENTITY_ID}</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${options.extensions ? `<samlp:Extensions>${options.extensions}</samlp:Extensions>` : ""}${body}</samlp:Response>`;

const signXml = (
	xml: string,
	options: {
		target: "assertion" | "response";
		key: KeyObject;
		signatureAlgorithm?: string;
		digestAlgorithm?: string;
	},
): string => {
	const isAssertion = options.target === "assertion";
	const referenceXpath = isAssertion
		? "//*[local-name(.)='Assertion']"
		: "/*[local-name(.)='Response']";
	const anchorXpath = isAssertion
		? "//*[local-name(.)='Assertion']/*[local-name(.)='Issuer']"
		: "/*[local-name(.)='Response']/*[local-name(.)='Issuer']";
	const signatureAlgorithm = options.signatureAlgorithm ?? RSA_SHA256;
	const signer = new SignedXml({
		privateKey: options.key,
		signatureAlgorithm,
		canonicalizationAlgorithm: EXC_C14N,
	});
	if (signatureAlgorithm === ECDSA_SHA256) {
		signer.SignatureAlgorithms[ECDSA_SHA256] = TestEcdsaSha256Signer as never;
	}
	signer.addReference({
		xpath: referenceXpath,
		transforms: [ENVELOPED, EXC_C14N],
		digestAlgorithm: options.digestAlgorithm ?? SHA256,
	});
	signer.computeSignature(xml, {
		location: { reference: anchorXpath, action: "after" },
	});
	return signer.getSignedXml();
};

const signedAssertionOnly = (
	options: AssertionOptions = {},
	key: KeyObject = rsaKeys.privateKey,
): string => {
	const unsigned = responseXml(assertionXml(options));
	return signXml(unsigned, { target: "assertion", key });
};

const extractAssertion = (xml: string): string => {
	const match = xml.match(/<saml:Assertion[\s\S]*<\/saml:Assertion>/);
	if (!match) {
		throw new Error("assertion not found in test fixture");
	}
	return match[0];
};

const toBase64 = (xml: string): string => Buffer.from(xml).toString("base64");

const gateway = new XmlCryptoSamlGateway();

const verifyInput = (
	samlResponseXml: string,
	overrides: Partial<{
		identityProviderEntityId: string;
		certificatePem: string;
		audience: string;
		acsUrl: string;
		expectedRequestId: string;
		nowIso: string;
	}> = {},
) => ({
	samlResponseBase64: toBase64(samlResponseXml),
	identityProviderEntityId: IDP_ENTITY_ID,
	certificatePem: trustedRsaCertPem,
	audience: SP_ENTITY_ID,
	acsUrl: ACS_URL,
	expectedRequestId: REQUEST_ID,
	nowIso: NOW,
	...overrides,
});

const accepted = {
	ok: true,
	assertionId: ASSERTION_ID,
	email: EMAIL,
	notOnOrAfterIso: NOT_ON_OR_AFTER,
};

const parseXml = (xml: string) =>
	new DOMParser().parseFromString(xml, "text/xml");

describe("XmlCryptoSamlGateway.buildAuthnRequestUrl", () => {
	it("encodes a deflated AuthnRequest whose attributes survive XML escaping", async () => {
		const issuer = `https://sp.example.test/m?x=1&y="2"<3>'4'`;
		const relayState = "state&x=<y>";
		const url = await gateway.buildAuthnRequestUrl({
			ssoUrl: SSO_URL,
			requestId: REQUEST_ID,
			issuer,
			acsUrl: ACS_URL,
			relayState,
			issuedAtIso: NOW,
		});

		const parsed = new URL(url);
		expect(`${parsed.origin}${parsed.pathname}`).toBe(SSO_URL);
		expect(parsed.searchParams.get("RelayState")).toBe(relayState);

		const samlRequest = parsed.searchParams.get("SAMLRequest");
		if (samlRequest === null) {
			throw new Error("SAMLRequest is missing");
		}
		const xml = inflateRawSync(Buffer.from(samlRequest, "base64")).toString(
			"utf8",
		);
		const root = parseXml(xml).documentElement;
		expect(root.localName).toBe("AuthnRequest");
		expect(root.getAttribute("ID")).toBe(REQUEST_ID);
		expect(root.getAttribute("IssueInstant")).toBe(NOW);
		expect(root.getAttribute("Destination")).toBe(SSO_URL);
		expect(root.getAttribute("AssertionConsumerServiceURL")).toBe(ACS_URL);
		expect(root.getElementsByTagNameNS("*", "Issuer")[0]?.textContent).toBe(
			issuer,
		);
	});

	it("escapes a requestId containing markup so it stays a single attribute value", async () => {
		const url = await gateway.buildAuthnRequestUrl({
			ssoUrl: SSO_URL,
			requestId: `"><injected/>`,
			issuer: SP_ENTITY_ID,
			acsUrl: ACS_URL,
			relayState: "",
			issuedAtIso: NOW,
		});
		const samlRequest = new URL(url).searchParams.get("SAMLRequest");
		if (samlRequest === null) {
			throw new Error("SAMLRequest is missing");
		}
		const xml = inflateRawSync(Buffer.from(samlRequest, "base64")).toString(
			"utf8",
		);
		const root = parseXml(xml).documentElement;
		expect(root.getAttribute("ID")).toBe(`"><injected/>`);
		expect(root.getElementsByTagNameNS("*", "injected")).toHaveLength(0);
	});
});

describe("XmlCryptoSamlGateway.buildServiceProviderMetadata", () => {
	it("builds EntityDescriptor metadata with escaped entity ID and ACS location", () => {
		const entityId = `https://sp.example.test/m?a=1&b="2"<3>`;
		const acsUrl = `${ACS_URL}?x=<&>`;
		const metadata = gateway.buildServiceProviderMetadata({
			entityId,
			acsUrl,
		});

		expect(metadata).not.toContain("<!DOCTYPE");
		const doc = parseXml(metadata);
		expect(doc.documentElement.localName).toBe("EntityDescriptor");
		expect(doc.documentElement.getAttribute("entityID")).toBe(entityId);
		const acs = doc.getElementsByTagNameNS(
			METADATA_NS,
			"AssertionConsumerService",
		)[0];
		expect(acs?.getAttribute("Location")).toBe(acsUrl);
		expect(acs?.getAttribute("Binding")).toBe(
			"urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST",
		);
	});
});

describe("XmlCryptoSamlGateway.verifyResponse: accepted responses", () => {
	it("accepts a response with a signed assertion", async () => {
		const xml = responseXml(extractAssertion(signedAssertionOnly()));
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual(accepted);
	});

	it("accepts a response whose signature covers the Response element", async () => {
		const unsigned = responseXml(assertionXml());
		const signed = signXml(unsigned, {
			target: "response",
			key: rsaKeys.privateKey,
		});
		expect(await gateway.verifyResponse(verifyInput(signed))).toEqual(accepted);
	});

	it("accepts a response with ECDSA-SHA256 signed assertion", async () => {
		const unsigned = responseXml(assertionXml());
		const signed = signXml(unsigned, {
			target: "assertion",
			key: ecKeys.privateKey,
			signatureAlgorithm: ECDSA_SHA256,
		});
		expect(
			await gateway.verifyResponse(
				verifyInput(signed, { certificatePem: trustedEcCertPem }),
			),
		).toEqual(accepted);
	});

	it("accepts a validity check at the 60 second clock-skew boundary", async () => {
		const xml = responseXml(extractAssertion(signedAssertionOnly()));
		expect(
			await gateway.verifyResponse(
				verifyInput(xml, { nowIso: "2026-12-28T12:06:00.000Z" }),
			),
		).toEqual(accepted);
	});
});

describe("XmlCryptoSamlGateway.verifyResponse: signature rejection", () => {
	it("rejects a tampered signed assertion", async () => {
		const signed = signedAssertionOnly();
		const tampered = signed.replace(EMAIL, "attacker@example.test");
		expect(await gateway.verifyResponse(verifyInput(tampered))).toEqual({
			ok: false,
			reason: "signatureInvalid",
		});
	});

	it("rejects an unsigned assertion", async () => {
		const xml = responseXml(assertionXml());
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "signatureInvalid",
		});
	});

	it("rejects a response signed with a key other than the trusted certificate", async () => {
		const unsigned = responseXml(assertionXml());
		const signed = signXml(unsigned, {
			target: "assertion",
			key: otherRsaKeys.privateKey,
		});
		expect(await gateway.verifyResponse(verifyInput(signed))).toEqual({
			ok: false,
			reason: "signatureInvalid",
		});
	});

	it("rejects a signature made with the SHA-1 signature algorithm", async () => {
		const unsigned = responseXml(assertionXml());
		const signed = signXml(unsigned, {
			target: "assertion",
			key: rsaKeys.privateKey,
			signatureAlgorithm: RSA_SHA1,
		});
		expect(await gateway.verifyResponse(verifyInput(signed))).toEqual({
			ok: false,
			reason: "signatureInvalid",
		});
	});

	it("rejects a reference digested with SHA-1", async () => {
		const unsigned = responseXml(assertionXml());
		const signed = signXml(unsigned, {
			target: "assertion",
			key: rsaKeys.privateKey,
			digestAlgorithm: SHA1,
		});
		expect(await gateway.verifyResponse(verifyInput(signed))).toEqual({
			ok: false,
			reason: "signatureInvalid",
		});
	});

	it("rejects a signature placed outside the assertion and the response", async () => {
		const signedAssertion = extractAssertion(signedAssertionOnly());
		const signatureMatch = signedAssertion.match(
			/<(?:ds:)?Signature[\s\S]*<\/(?:ds:)?Signature>/,
		);
		if (!signatureMatch) {
			throw new Error("signature not found in test fixture");
		}
		const withoutSignature = signedAssertion.replace(signatureMatch[0], "");
		const moved = responseXml(withoutSignature, {
			extensions: signatureMatch[0],
		});
		expect(await gateway.verifyResponse(verifyInput(moved))).toEqual({
			ok: false,
			reason: "signatureInvalid",
		});
	});
});

describe("XmlCryptoSamlGateway.verifyResponse: claim rejection", () => {
	it("rejects a validly signed assertion that has expired", async () => {
		const xml = responseXml(extractAssertion(signedAssertionOnly()));
		expect(
			await gateway.verifyResponse(
				verifyInput(xml, { nowIso: "2026-12-28T12:06:01.000Z" }),
			),
		).toEqual({ ok: false, reason: "expired" });
	});

	it("rejects a validly signed assertion whose validity has not begun", async () => {
		const xml = responseXml(extractAssertion(signedAssertionOnly()));
		expect(
			await gateway.verifyResponse(
				verifyInput(xml, { nowIso: "2026-12-28T11:53:59.000Z" }),
			),
		).toEqual({ ok: false, reason: "documentInvalid" });
	});

	it("rejects a signed assertion with a different audience", async () => {
		const xml = responseXml(
			extractAssertion(
				signedAssertionOnly({ audience: "https://other.example.test" }),
			),
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "audienceMismatch",
		});
	});

	it("rejects a signed assertion whose subject recipient is another ACS URL", async () => {
		const xml = responseXml(
			extractAssertion(
				signedAssertionOnly({ recipient: "https://other.example.test/acs" }),
			),
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "recipientMismatch",
		});
	});

	it("rejects a signed assertion issued by another identity provider", async () => {
		const xml = responseXml(
			extractAssertion(
				signedAssertionOnly({ issuer: "https://other-idp.example.test" }),
			),
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "issuerMismatch",
		});
	});

	it("rejects a signed assertion answering another request", async () => {
		const xml = responseXml(
			extractAssertion(signedAssertionOnly({ inResponseTo: "_other-request" })),
			{ inResponseTo: "_other-request" },
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "requestMismatch",
		});
	});
});

describe("XmlCryptoSamlGateway.verifyResponse: document rejection", () => {
	it("rejects a document type declaration", async () => {
		const xml = signedAssertionOnly().replace(
			"<samlp:Response",
			`<!DOCTYPE samlp:Response [<!ENTITY x "y">]><samlp:Response`,
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects a processing instruction inside the response", async () => {
		const xml = signedAssertionOnly().replace(
			"</samlp:Response>",
			`<?pi injected?></samlp:Response>`,
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects a NameID split by a comment", async () => {
		const xml = responseXml(
			extractAssertion(
				signedAssertionOnly({ email: "member<!--split-->@example.test" }),
			),
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects an encrypted assertion", async () => {
		const xml = responseXml(
			`<saml:EncryptedAssertion><xenc:EncryptedData xmlns:xenc="http://www.w3.org/2001/04/xmlenc#"/></saml:EncryptedAssertion>`,
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects two assertions", async () => {
		const xml = responseXml(
			`${assertionXml({ assertionId: "_first" })}${assertionXml({ assertionId: "_second" })}`,
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects an assertion whose ID duplicates another element's ID", async () => {
		const xml = responseXml(assertionXml({ assertionId: RESPONSE_ID }));
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects bytes that are not a well-formed XML document", async () => {
		expect(
			await gateway.verifyResponse({
				...verifyInput(""),
				samlResponseBase64: toBase64("<samlp:Response><unclosed>"),
			}),
		).toEqual({ ok: false, reason: "documentInvalid" });
	});

	const xswBase = (): string => extractAssertion(signedAssertionOnly());
	const evilAssertion = (): string =>
		assertionXml({ assertionId: "_evil", email: "attacker@example.test" });

	it("rejects XSW1: an unsigned forged assertion placed before the signed one", async () => {
		const xml = responseXml(`${evilAssertion()}${xswBase()}`);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects XSW2: an unsigned forged assertion placed after the signed one", async () => {
		const xml = responseXml(`${xswBase()}${evilAssertion()}`);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects XSW3: a forged assertion reusing the signed assertion ID", async () => {
		const xml = responseXml(
			`${assertionXml({ assertionId: ASSERTION_ID, email: "attacker@example.test" })}${xswBase()}`,
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects XSW4: the signed assertion nested inside a forged assertion", async () => {
		const xml = responseXml(
			`<saml:Assertion xmlns:saml="${SAML_ASSERTION_NS}" ID="_evil" Version="2.0"><saml:Issuer>${IDP_ENTITY_ID}</saml:Issuer>${xswBase()}</saml:Assertion>`,
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects XSW5: a forged assertion inside the signature Object element", async () => {
		const signed = xswBase();
		const withObject = signed.replace(
			/<\/((?:ds:)?Signature)>/,
			`<ds:Object xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${evilAssertion()}</ds:Object></$1>`,
		);
		expect(withObject).not.toBe(signed);
		expect(
			await gateway.verifyResponse(verifyInput(responseXml(withObject))),
		).toEqual({ ok: false, reason: "documentInvalid" });
	});

	it("rejects XSW6: a forged assertion placed in the response Extensions", async () => {
		const xml = responseXml(xswBase(), { extensions: evilAssertion() });
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects XSW7: the signed assertion moved into Extensions beside a forged one", async () => {
		const xml = responseXml(evilAssertion(), { extensions: xswBase() });
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});

	it("rejects XSW8: the signed assertion moved into the Advice of a forged assertion", async () => {
		const xml = responseXml(
			`<saml:Assertion xmlns:saml="${SAML_ASSERTION_NS}" ID="_evil" Version="2.0"><saml:Issuer>${IDP_ENTITY_ID}</saml:Issuer><saml:Advice>${xswBase()}</saml:Advice></saml:Assertion>`,
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});
});

describe("XmlCryptoSamlGateway.verifyResponse: input contract", () => {
	it("rejects a response whose StatusCode is not Success", async () => {
		const xml = responseXml(extractAssertion(signedAssertionOnly())).replace(
			"status:Success",
			"status:Requester",
		);
		expect(await gateway.verifyResponse(verifyInput(xml))).toEqual({
			ok: false,
			reason: "documentInvalid",
		});
	});
});
