import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	base32Decode,
	totpCode,
	totpTimeStep,
} from "../../../domain/usecase/totp";
import {
	createPaidSaasHarness,
	OWNER_EMAIL,
	OWNER_PASSWORD,
	type PaidSaasHarness,
	START_ISO,
} from "./paidSaasSqlHarness";

const LOGIN_ISO = new Date(Date.parse(START_ISO) + 60_000).toISOString();

describe("two-factor login with paid sign-up OFF", () => {
	let harness: PaidSaasHarness;
	let secret: Uint8Array;

	beforeEach(async () => {
		harness = createPaidSaasHarness();
		harness.start();
		const { cookie } = await harness.signUpOwner();
		const setup = await harness.call("POST", "/api/me/two-factor/setup", {
			cookie,
			body: {},
		});
		const { otpAuthUri } = (await setup.json()) as { otpAuthUri: string };
		secret = base32Decode(
			new URL(otpAuthUri).searchParams.get("secret") as string,
		);
		const enable = await harness.call("POST", "/api/me/two-factor/enable", {
			cookie,
			body: { code: await totpCode(secret, totpTimeStep(START_ISO)) },
		});
		expect(enable.status).toBe(200);
		(harness.env as { PAID_SIGN_UP_ENABLED: string }).PAID_SIGN_UP_ENABLED = "";
		vi.setSystemTime(new Date(LOGIN_ISO));
	});

	afterEach(() => {
		vi.restoreAllMocks();
		harness.stop();
	});

	const loginAndVerify = async () => {
		const login = await harness.call("POST", "/api/login", {
			body: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
		});
		const challenge = (await login.json()) as {
			twoFactorRequired?: boolean;
			challengeToken: string;
		};
		expect(challenge.twoFactorRequired).toBe(true);
		return harness.call("POST", "/api/login/two-factor", {
			body: {
				challengeToken: challenge.challengeToken,
				code: await totpCode(secret, totpTimeStep(LOGIN_ISO)),
			},
		});
	};

	it("signs the user in when SECRET_ENCRYPTION_KEY is set", async () => {
		const verified = await loginAndVerify();
		expect(verified.status).toBe(200);
		const me = await harness.call("GET", "/api/me", {
			cookie: harness.sessionCookieOf(verified),
		});
		expect(me.status).toBe(200);
	});

	it("answers an explicit error and logs the reason when SECRET_ENCRYPTION_KEY is absent", async () => {
		delete (harness.env as { SECRET_ENCRYPTION_KEY?: string })
			.SECRET_ENCRYPTION_KEY;
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		const verified = await loginAndVerify();
		expect(verified.status).toBe(503);
		expect(await verified.json()).toEqual({
			error: { code: "twoFactorKeyMissing" },
		});
		expect(logged).toHaveBeenCalledWith(
			expect.stringContaining("SECRET_ENCRYPTION_KEY"),
		);
	});
});
