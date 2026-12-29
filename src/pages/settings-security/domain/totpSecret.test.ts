import { describe, expect, it } from "vitest";
import { totpSecretFromOtpAuthUri } from "./totpSecret";

describe("totpSecretFromOtpAuthUri", () => {
	it("returns the secret parameter of a TOTP URI and null for every other input", () => {
		const cases: Array<{ uri: string; expected: string | null }> = [
			{
				uri: "otpauth://totp/Facilitator:user@example.com?secret=ABCDEFGHIJKLMNOP&issuer=Facilitator",
				expected: "ABCDEFGHIJKLMNOP",
			},
			{
				uri: "otpauth://totp/Facilitator:user@example.com?issuer=Facilitator",
				expected: null,
			},
			{
				uri: "otpauth://totp/Facilitator:user@example.com?secret=",
				expected: null,
			},
			{
				uri: "https://example.com/?secret=ABCDEFGHIJKLMNOP",
				expected: null,
			},
		];
		for (const { uri, expected } of cases) {
			expect(totpSecretFromOtpAuthUri(uri)).toBe(expected);
		}
	});
});
