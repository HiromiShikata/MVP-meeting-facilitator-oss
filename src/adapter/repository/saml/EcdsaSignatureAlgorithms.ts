import { createSign, createVerify } from "node:crypto";

export const ECDSA_SHA256_ALGORITHM =
	"http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256";
export const ECDSA_SHA512_ALGORITHM =
	"http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha512";

const createEcdsaSignatureAlgorithm = (
	algorithmName: string,
	hash: "SHA256" | "SHA512",
) =>
	class EcdsaSignatureAlgorithm {
		getSignature(signedInfo: string, privateKey: string): string {
			return createSign(hash)
				.update(signedInfo)
				.sign({ key: privateKey, dsaEncoding: "ieee-p1363" }, "base64");
		}

		verifySignature(
			material: string,
			key: string,
			signatureValue: string,
		): boolean {
			return createVerify(hash)
				.update(material)
				.verify({ key, dsaEncoding: "ieee-p1363" }, signatureValue, "base64");
		}

		getAlgorithmName(): string {
			return algorithmName;
		}
	};

export const EcdsaSha256SignatureAlgorithm = createEcdsaSignatureAlgorithm(
	ECDSA_SHA256_ALGORITHM,
	"SHA256",
);

export const EcdsaSha512SignatureAlgorithm = createEcdsaSignatureAlgorithm(
	ECDSA_SHA512_ALGORITHM,
	"SHA512",
);
