import { promisify } from "node:util";
import { deflateRaw } from "node:zlib";
import {
	DOMParser,
	type Document,
	type Element,
	type Node,
} from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";
import type { SamlGateway } from "../../../domain/usecase/adapter-interface/SamlGateway";
import {
	ECDSA_SHA256_ALGORITHM,
	ECDSA_SHA512_ALGORITHM,
	EcdsaSha256SignatureAlgorithm,
	EcdsaSha512SignatureAlgorithm,
} from "./EcdsaSignatureAlgorithms";

const SAML_PROTOCOL_NS = "urn:oasis:names:tc:SAML:2.0:protocol";
const SAML_ASSERTION_NS = "urn:oasis:names:tc:SAML:2.0:assertion";
const SAML_METADATA_NS = "urn:oasis:names:tc:SAML:2.0:metadata";
const XMLDSIG_NS = "http://www.w3.org/2000/09/xmldsig#";
const HTTP_POST_BINDING = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST";
const STATUS_SUCCESS = "urn:oasis:names:tc:SAML:2.0:status:Success";
const BEARER_METHOD = "urn:oasis:names:tc:SAML:2.0:cm:bearer";

const RSA_SHA256_ALGORITHM =
	"http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const RSA_SHA512_ALGORITHM =
	"http://www.w3.org/2001/04/xmldsig-more#rsa-sha512";
const SHA256_DIGEST = "http://www.w3.org/2001/04/xmlenc#sha256";
const SHA512_DIGEST = "http://www.w3.org/2001/04/xmlenc#sha512";
const ENVELOPED_SIGNATURE =
	"http://www.w3.org/2000/09/xmldsig#enveloped-signature";
const EXCLUSIVE_C14N = "http://www.w3.org/2001/10/xml-exc-c14n#";
const INCLUSIVE_C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";

const ALLOWED_SIGNATURE_ALGORITHMS = new Set([
	RSA_SHA256_ALGORITHM,
	RSA_SHA512_ALGORITHM,
	ECDSA_SHA256_ALGORITHM,
	ECDSA_SHA512_ALGORITHM,
]);
const ALLOWED_DIGEST_ALGORITHMS = new Set([SHA256_DIGEST, SHA512_DIGEST]);
const ALLOWED_TRANSFORMS = new Set([
	ENVELOPED_SIGNATURE,
	EXCLUSIVE_C14N,
	INCLUSIVE_C14N,
]);
const ALLOWED_CANONICALIZATION_METHODS = new Set([
	EXCLUSIVE_C14N,
	INCLUSIVE_C14N,
]);

const CLOCK_SKEW_MS = 60_000;
const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const PROCESSING_INSTRUCTION_NODE = 7;

const XML_ESCAPES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&apos;",
};

const deflateRawAsync = promisify(deflateRaw);

const escapeXml = (value: string): string =>
	value.replace(/[&<>"']/g, (character) => XML_ESCAPES[character] ?? character);

const parseStrict = (xml: string): Document | null => {
	const parser = new DOMParser({
		onError: (level: string, message: string) => {
			if (level === "error" || level === "fatalError") {
				throw new Error(message);
			}
		},
	});
	try {
		return parser.parseFromString(xml, "text/xml");
	} catch {
		return null;
	}
};

const childElements = (parent: Node): Element[] =>
	Array.from(parent.childNodes).filter(
		(child): child is Element => child.nodeType === ELEMENT_NODE,
	);

const descendantElements = (parent: Node): Element[] =>
	childElements(parent).flatMap((child) => [
		child,
		...descendantElements(child),
	]);

const isNamed = (element: Element, namespace: string, localName: string) =>
	element.namespaceURI === namespace && element.localName === localName;

const childrenNamed = (
	parent: Node | null,
	namespace: string,
	localName: string,
): Element[] =>
	parent === null
		? []
		: childElements(parent).filter((child) =>
				isNamed(child, namespace, localName),
			);

const firstChildNamed = (
	parent: Node | null,
	namespace: string,
	localName: string,
): Element | null => childrenNamed(parent, namespace, localName)[0] ?? null;

const hasProcessingInstruction = (node: Node): boolean =>
	Array.from(node.childNodes).some(
		(child) =>
			child.nodeType === PROCESSING_INSTRUCTION_NODE ||
			hasProcessingInstruction(child),
	);

const parseInstant = (value: string): number | null => {
	if (value === "") {
		return null;
	}
	const milliseconds = Date.parse(value);
	return Number.isNaN(milliseconds) ? null : milliseconds;
};

const attributeOf = (element: Element | null, name: string): string =>
	element?.getAttribute(name) ?? "";

const textOf = (element: Element | null): string | null =>
	element === null ? null : element.textContent;

const isStructurallyAllowedSignature = (signature: Element): boolean => {
	const signedElement = signature.parentNode;
	if (signedElement === null || signedElement.nodeType !== ELEMENT_NODE) {
		return false;
	}
	const signedId = attributeOf(signedElement as Element, "ID");
	const signedInfo = firstChildNamed(signature, XMLDSIG_NS, "SignedInfo");
	const signatureMethod = firstChildNamed(
		signedInfo,
		XMLDSIG_NS,
		"SignatureMethod",
	);
	const canonicalizationMethod = firstChildNamed(
		signedInfo,
		XMLDSIG_NS,
		"CanonicalizationMethod",
	);
	const references = childrenNamed(signedInfo, XMLDSIG_NS, "Reference");
	if (
		signedId === "" ||
		signedInfo === null ||
		signatureMethod === null ||
		canonicalizationMethod === null ||
		references.length !== 1
	) {
		return false;
	}
	const reference = references[0];
	if (reference === undefined) {
		return false;
	}
	const digestMethod = firstChildNamed(reference, XMLDSIG_NS, "DigestMethod");
	const transforms = childrenNamed(
		firstChildNamed(reference, XMLDSIG_NS, "Transforms"),
		XMLDSIG_NS,
		"Transform",
	);
	return (
		attributeOf(reference, "URI") === `#${signedId}` &&
		ALLOWED_SIGNATURE_ALGORITHMS.has(
			attributeOf(signatureMethod, "Algorithm"),
		) &&
		ALLOWED_CANONICALIZATION_METHODS.has(
			attributeOf(canonicalizationMethod, "Algorithm"),
		) &&
		digestMethod !== null &&
		ALLOWED_DIGEST_ALGORITHMS.has(attributeOf(digestMethod, "Algorithm")) &&
		transforms.length > 0 &&
		transforms.every((transform) =>
			ALLOWED_TRANSFORMS.has(attributeOf(transform, "Algorithm")),
		)
	);
};

const isCryptographicallyValid = (
	xml: string,
	signature: Element,
	certificatePem: string,
): boolean => {
	try {
		const verifier = new SignedXml({ publicCert: certificatePem });
		verifier.SignatureAlgorithms[ECDSA_SHA256_ALGORITHM] =
			EcdsaSha256SignatureAlgorithm;
		verifier.SignatureAlgorithms[ECDSA_SHA512_ALGORITHM] =
			EcdsaSha512SignatureAlgorithm;
		verifier.loadSignature(signature.toString());
		return verifier.checkSignature(xml);
	} catch {
		return false;
	}
};

export class XmlCryptoSamlGateway implements SamlGateway {
	async buildAuthnRequestUrl(input: {
		ssoUrl: string;
		requestId: string;
		issuer: string;
		acsUrl: string;
		relayState: string;
		issuedAtIso: string;
	}): Promise<string> {
		const xml = `<samlp:AuthnRequest xmlns:samlp="${SAML_PROTOCOL_NS}" xmlns:saml="${SAML_ASSERTION_NS}" ID="${escapeXml(input.requestId)}" Version="2.0" IssueInstant="${escapeXml(input.issuedAtIso)}" Destination="${escapeXml(input.ssoUrl)}" AssertionConsumerServiceURL="${escapeXml(input.acsUrl)}" ProtocolBinding="${HTTP_POST_BINDING}"><saml:Issuer>${escapeXml(input.issuer)}</saml:Issuer></samlp:AuthnRequest>`;
		const deflated = await deflateRawAsync(Buffer.from(xml, "utf8"));
		const url = new URL(input.ssoUrl);
		url.searchParams.set("SAMLRequest", deflated.toString("base64"));
		url.searchParams.set("RelayState", input.relayState);
		return url.toString();
	}

	buildServiceProviderMetadata(input: {
		entityId: string;
		acsUrl: string;
	}): string {
		return `<md:EntityDescriptor xmlns:md="${SAML_METADATA_NS}" entityID="${escapeXml(input.entityId)}"><md:SPSSODescriptor protocolSupportEnumeration="${SAML_PROTOCOL_NS}"><md:NameIDFormat>urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress</md:NameIDFormat><md:AssertionConsumerService Binding="${HTTP_POST_BINDING}" Location="${escapeXml(input.acsUrl)}" index="0"/></md:SPSSODescriptor></md:EntityDescriptor>`;
	}

	async verifyResponse(input: {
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
	> {
		const reject = (
			reason:
				| "documentInvalid"
				| "signatureInvalid"
				| "issuerMismatch"
				| "audienceMismatch"
				| "recipientMismatch"
				| "requestMismatch"
				| "expired",
		) => ({ ok: false as const, reason });

		const xml = Buffer.from(input.samlResponseBase64, "base64").toString(
			"utf8",
		);
		if (/<!(?:DOCTYPE|ENTITY)/i.test(xml)) {
			return reject("documentInvalid");
		}
		const doc = parseStrict(xml);
		if (doc === null || doc.documentElement === null) {
			return reject("documentInvalid");
		}
		if (hasProcessingInstruction(doc)) {
			return reject("documentInvalid");
		}
		const root = doc.documentElement;
		if (!isNamed(root, SAML_PROTOCOL_NS, "Response")) {
			return reject("documentInvalid");
		}
		const statusCode = firstChildNamed(
			firstChildNamed(root, SAML_PROTOCOL_NS, "Status"),
			SAML_PROTOCOL_NS,
			"StatusCode",
		);
		if (attributeOf(statusCode, "Value") !== STATUS_SUCCESS) {
			return reject("documentInvalid");
		}

		const elements = [root, ...descendantElements(root)];
		const ids = elements
			.map((element) => attributeOf(element, "ID"))
			.filter((id) => id !== "");
		if (new Set(ids).size !== ids.length) {
			return reject("documentInvalid");
		}
		if (
			elements.some((e) => isNamed(e, SAML_ASSERTION_NS, "EncryptedAssertion"))
		) {
			return reject("documentInvalid");
		}
		const assertions = elements.filter((e) =>
			isNamed(e, SAML_ASSERTION_NS, "Assertion"),
		);
		const [assertion] = assertions;
		if (assertions.length !== 1 || assertion === undefined) {
			return reject("documentInvalid");
		}
		if (assertion.parentNode !== root) {
			return reject("documentInvalid");
		}

		const signatures = elements.filter((e) =>
			isNamed(e, XMLDSIG_NS, "Signature"),
		);
		if (
			signatures.length === 0 ||
			signatures.some(
				(signature) =>
					(signature.parentNode !== root &&
						signature.parentNode !== assertion) ||
					!isStructurallyAllowedSignature(signature),
			)
		) {
			return reject("signatureInvalid");
		}
		if (
			!signatures.every((signature) =>
				isCryptographicallyValid(xml, signature, input.certificatePem),
			)
		) {
			return reject("signatureInvalid");
		}

		const issuer = firstChildNamed(assertion, SAML_ASSERTION_NS, "Issuer");
		const responseIssuer = firstChildNamed(root, SAML_PROTOCOL_NS, "Issuer");
		if (
			textOf(issuer) !== input.identityProviderEntityId ||
			(responseIssuer !== null &&
				textOf(responseIssuer) !== input.identityProviderEntityId)
		) {
			return reject("issuerMismatch");
		}

		const conditions = firstChildNamed(
			assertion,
			SAML_ASSERTION_NS,
			"Conditions",
		);
		const notOnOrAfterMs = parseInstant(
			attributeOf(conditions, "NotOnOrAfter"),
		);
		const notBeforeMs = parseInstant(attributeOf(conditions, "NotBefore"));
		if (conditions === null || notOnOrAfterMs === null) {
			return reject("documentInvalid");
		}
		const nowMs = parseInstant(input.nowIso);
		if (nowMs === null) {
			throw new Error("nowIso must be an ISO timestamp");
		}
		if (nowMs > notOnOrAfterMs + CLOCK_SKEW_MS) {
			return reject("expired");
		}
		if (notBeforeMs !== null && nowMs < notBeforeMs - CLOCK_SKEW_MS) {
			return reject("documentInvalid");
		}

		const audiences = descendantElements(conditions)
			.filter((e) => isNamed(e, SAML_ASSERTION_NS, "Audience"))
			.map((e) => e.textContent);
		if (!audiences.includes(input.audience)) {
			return reject("audienceMismatch");
		}

		const subject = firstChildNamed(assertion, SAML_ASSERTION_NS, "Subject");
		const confirmation = firstChildNamed(
			subject,
			SAML_ASSERTION_NS,
			"SubjectConfirmation",
		);
		const confirmationData = firstChildNamed(
			confirmation,
			SAML_ASSERTION_NS,
			"SubjectConfirmationData",
		);
		if (
			attributeOf(confirmation, "Method") !== BEARER_METHOD ||
			confirmationData === null
		) {
			return reject("documentInvalid");
		}
		if (
			attributeOf(root, "InResponseTo") !== input.expectedRequestId ||
			attributeOf(confirmationData, "InResponseTo") !== input.expectedRequestId
		) {
			return reject("requestMismatch");
		}
		if (
			attributeOf(confirmationData, "Recipient") !== input.acsUrl ||
			attributeOf(root, "Destination") !== input.acsUrl
		) {
			return reject("recipientMismatch");
		}
		const confirmationExpiryMs = parseInstant(
			attributeOf(confirmationData, "NotOnOrAfter"),
		);
		if (
			confirmationExpiryMs !== null &&
			nowMs > confirmationExpiryMs + CLOCK_SKEW_MS
		) {
			return reject("expired");
		}

		const nameId = firstChildNamed(subject, SAML_ASSERTION_NS, "NameID");
		const email = nameId?.textContent ?? null;
		if (
			nameId === null ||
			email === null ||
			email === "" ||
			nameId.childNodes.length !== 1 ||
			nameId.firstChild?.nodeType !== TEXT_NODE
		) {
			return reject("documentInvalid");
		}

		return {
			ok: true,
			assertionId: attributeOf(assertion, "ID"),
			email,
			notOnOrAfterIso: new Date(notOnOrAfterMs).toISOString(),
		};
	}
}
