import { describe, expect, it } from "vitest";
import {
	base32Decode,
	base32Encode,
	matchTotpStep,
	otpAuthUri,
	totpCode,
	totpTimeStep,
} from "./totp";

const rfcSecret = new TextEncoder().encode("12345678901234567890");

describe("totp", () => {
	it.each([
		[59, "287082"],
		[1111111109, "081804"],
		[1111111111, "050471"],
		[1234567890, "005924"],
		[2000000000, "279037"],
		[20000000000, "353130"],
	])(
		"matches the RFC 6238 SHA-1 vector at unix time %i",
		async (unixSeconds, expected) => {
			expect(await totpCode(rfcSecret, Math.floor(unixSeconds / 30))).toBe(
				expected,
			);
		},
	);

	it("derives the 30 second time step from a UTC ISO time", () => {
		expect(totpTimeStep("1970-01-01T00:00:59.000Z")).toBe(1);
		expect(totpTimeStep("1970-01-01T00:01:00.000Z")).toBe(2);
	});

	it.each([
		["foobar", "MZXW6YTBOI"],
		["", ""],
		["f", "MY"],
	])("base32 encodes %j without padding as %j", (text, encoded) => {
		expect(base32Encode(new TextEncoder().encode(text))).toBe(encoded);
		expect(new TextDecoder().decode(base32Decode(encoded))).toBe(text);
	});

	it("accepts the code of the current step and the adjacent steps only", async () => {
		const step = 1000;
		const previous = await totpCode(rfcSecret, step - 1);
		const current = await totpCode(rfcSecret, step);
		const next = await totpCode(rfcSecret, step + 1);
		const far = await totpCode(rfcSecret, step + 2);
		expect(
			await matchTotpStep({
				secret: rfcSecret,
				code: current,
				timeStep: step,
				lastUsedTimeStep: null,
			}),
		).toBe(step);
		expect(
			await matchTotpStep({
				secret: rfcSecret,
				code: previous,
				timeStep: step,
				lastUsedTimeStep: null,
			}),
		).toBe(step - 1);
		expect(
			await matchTotpStep({
				secret: rfcSecret,
				code: next,
				timeStep: step,
				lastUsedTimeStep: null,
			}),
		).toBe(step + 1);
		expect(
			await matchTotpStep({
				secret: rfcSecret,
				code: far,
				timeStep: step,
				lastUsedTimeStep: null,
			}),
		).toBeNull();
	});

	it("rejects a code whose time step was already used", async () => {
		const step = 1000;
		const current = await totpCode(rfcSecret, step);
		expect(
			await matchTotpStep({
				secret: rfcSecret,
				code: current,
				timeStep: step,
				lastUsedTimeStep: step,
			}),
		).toBeNull();
		expect(
			await matchTotpStep({
				secret: rfcSecret,
				code: current,
				timeStep: step,
				lastUsedTimeStep: step + 1,
			}),
		).toBeNull();
	});

	it("rejects a malformed code", async () => {
		expect(
			await matchTotpStep({
				secret: rfcSecret,
				code: "12345a",
				timeStep: 1000,
				lastUsedTimeStep: null,
			}),
		).toBeNull();
	});

	it("builds an otpauth URI with the secret and issuer", () => {
		const uri = otpAuthUri({
			issuer: "Facilitator MVP",
			accountName: "aoyama.hanako@platform.example",
			secretBase32: "MZXW6YTBOI",
		});
		const parsed = new URL(uri);
		expect(parsed.protocol).toBe("otpauth:");
		expect(parsed.host).toBe("totp");
		expect(parsed.searchParams.get("secret")).toBe("MZXW6YTBOI");
		expect(parsed.searchParams.get("issuer")).toBe("Facilitator MVP");
		expect(parsed.searchParams.get("algorithm")).toBeNull();
		expect(decodeURIComponent(parsed.pathname)).toBe(
			"/Facilitator MVP:aoyama.hanako@platform.example",
		);
	});
});
