import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../../../../worker";
import {
	base32Decode,
	totpCode,
	totpTimeStep,
} from "../../../domain/usecase/totp";
import {
	type PaidSaasHarness,
	START_ISO,
	OWNER_EMAIL,
	OWNER_PASSWORD,
	createPaidSaasHarness,
} from "./paidSaasSqlHarness";
import {
	authenticatedBody,
	body,
	json,
	login,
	makeApp,
	request,
} from "./testApp";

type Environment = Record<string, unknown>;
type ScheduledWorker = {
	scheduled: (
		controller: { cron: string; scheduledTime?: number },
		environment: unknown,
	) => Promise<void>;
};

const scheduledWorker = handler as unknown as ScheduledWorker;
const paidOnlyBindings = [
	"SES_REGION",
	"SES_ACCESS_KEY_ID",
	"SES_SECRET_ACCESS_KEY",
	"MAIL_FROM_ADDRESS",
	"OPERATOR_EMAIL",
	"SECRET_ENCRYPTION_KEY",
	"CODE_HASH_KEY",
	"APP_BASE_URL",
	"STRIPE_SECRET_KEY",
	"STRIPE_WEBHOOK_SECRET",
	"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
	"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
	"PAID_PLAN_INCLUDED_MEETING_MINUTES",
	"PAID_PLAN_STRIPE_PRICE_ID",
	"PAID_PLAN_STRIPE_TAX_RATE_ID",
];
const baseMeKeys = [
	"email",
	"id",
	"isSuperAdmin",
	"name",
	"tenantId",
	"tenantName",
	"tenantSlug",
];
const foreignOrigin = "https://foreign.example.net";
const START_MS = Date.parse(START_ISO);
const PERIOD_END_SECONDS = START_MS / 1000 + 30 * 24 * 60 * 60;

const environmentOf = (harness: PaidSaasHarness) =>
	harness.env as unknown as Environment;
const switchPaidSignUpOff = (harness: PaidSaasHarness) => {
	environmentOf(harness).PAID_SIGN_UP_ENABLED = "";
};
const auditRowCount = (harness: PaidSaasHarness) =>
	harness.query<{ count: number }>(
		"SELECT COUNT(*) AS count FROM tenant_audit_logs",
	)[0]?.count ?? 0;

describe("API and scheduled jobs with only the base bindings", () => {
	let harness: PaidSaasHarness;

	beforeEach(() => {
		harness = createPaidSaasHarness();
		harness.start();
	});

	afterEach(() => harness.stop());

	it("answers an API request when the paid and mail bindings are absent", async () => {
		const environment = environmentOf(harness);
		for (const key of paidOnlyBindings) delete environment[key];
		switchPaidSignUpOff(harness);
		const response = await harness.call("GET", "/api/auth/config");
		expect(response.status).toBe(200);
	});

	it("finishes the daily job and skips calendar invitation sync from the minute job when the paid and mail bindings are absent", async () => {
		const environment = environmentOf(harness);
		for (const key of paidOnlyBindings) delete environment[key];
		switchPaidSignUpOff(harness);
		const scheduledTime = START_MS;
		await expect(
			scheduledWorker.scheduled(
				{ cron: "0 3 * * *", scheduledTime },
				harness.env,
			),
		).resolves.toBeUndefined();
		await expect(
			scheduledWorker.scheduled(
				{ cron: "* * * * *", scheduledTime },
				harness.env,
			),
		).resolves.toBeUndefined();
	});
});

describe("sign-in, GET /api/me and mutations with the flag OFF", () => {
	let harness: PaidSaasHarness;

	beforeEach(async () => {
		harness = createPaidSaasHarness();
		harness.start();
		await harness.signUpOwner();
		switchPaidSignUpOff(harness);
	});

	afterEach(() => harness.stop());

	it("writes no tenant_audit_logs row for a sign-in, a failed sign-in, GET /api/me or a mutation", async () => {
		const before = auditRowCount(harness);
		const signedIn = await harness.call("POST", "/api/login", {
			body: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
		});
		expect(signedIn.status).toBe(200);
		const cookie = harness.sessionCookieOf(signedIn);
		const failed = await harness.call("POST", "/api/login", {
			body: { email: OWNER_EMAIL, password: "wrong-password-value" },
		});
		expect(failed.status).toBe(401);
		const me = await harness.call("GET", "/api/me", { cookie });
		expect(me.status).toBe(200);
		const mutation = await harness.call("PUT", "/api/me", {
			cookie,
			body: { name: "Owner Example Renamed" },
		});
		expect(mutation.status).toBe(200);
		expect(auditRowCount(harness)).toBe(before);
	});

	it("sends no outgoing mail when a route throws an uncaught error", async () => {
		const cookie = await harness.loginOwner();
		const mailsBefore = harness.mails.length;
		harness.failQueriesMatching(/from users/i);
		const response = await harness.call("GET", "/api/me", { cookie });
		harness.failQueriesMatching(null);
		expect(response.status).toBe(500);
		expect(harness.mails.length).toBe(mailsBefore);
	});

	it.each([
		{ label: "Stripe webhook", path: "/api/stripe/webhook" },
		{ label: "SAML ACS", path: "/api/sso/saml/acs" },
	])(
		"rejects a POST to the $label path from a foreign Origin as the base does",
		async ({ path }) => {
			const response = await harness.call("POST", path, {
				raw: "{}",
				headers: { origin: foreignOrigin },
			});
			expect(response.status).toBe(403);
			expect(
				((await response.json()) as { error: { code: string } }).error.code,
			).toBe("originForbidden");
		},
	);
});

describe("a tenant created by paid sign-up, after the flag is switched OFF", () => {
	let harness: PaidSaasHarness;

	beforeEach(() => {
		harness = createPaidSaasHarness();
		harness.start();
	});

	afterEach(() => harness.stop());

	it("keeps a tenant whose contract has ended refused by the access guard", async () => {
		const { tenantId, cookie } = await harness.signUpOwner();
		const checkout = await harness.call("POST", "/api/billing/checkout", {
			cookie,
			body: { planId: "standard" },
		});
		expect(checkout.status).toBe(200);
		const [sessionId] = harness.checkoutSessionIds();
		if (!sessionId) throw new Error("no checkout session");
		harness.payCheckout(sessionId);
		expect(
			(await harness.completedEvent(tenantId, "evt_checkout_off", "sub_off"))
				.status,
		).toBe(200);
		vi.setSystemTime(new Date(START_MS + 24 * 60 * 60 * 1000));
		expect(
			(
				await harness.deletedEvent(
					tenantId,
					"evt_deleted_off",
					"sub_off",
					PERIOD_END_SECONDS,
				)
			).status,
		).toBe(200);
		vi.setSystemTime(new Date(START_MS + 2 * 24 * 60 * 60 * 1000));
		switchPaidSignUpOff(harness);
		const ownerCookie = await harness.loginOwner();
		const meetings = await harness.call("GET", "/api/meetings", {
			cookie: ownerCookie,
		});
		expect(meetings.status).toBe(403);
		expect(
			((await meetings.json()) as { error: { code: string } }).error.code,
		).toBe("tenantEnded");
	});

	it("gives a second-factor challenge and no session to a paid sign-up user with two-factor authentication", async () => {
		const { cookie } = await harness.signUpOwner();
		const setup = await harness.call("POST", "/api/me/two-factor/setup", {
			cookie,
			body: {},
		});
		expect(setup.status).toBe(200);
		const { otpAuthUri } = (await setup.json()) as { otpAuthUri: string };
		const secret = base32Decode(
			new URL(otpAuthUri).searchParams.get("secret") ?? "",
		);
		const enable = await harness.call("POST", "/api/me/two-factor/enable", {
			cookie,
			body: { code: await totpCode(secret, totpTimeStep(START_ISO)) },
		});
		expect(enable.status).toBe(200);
		switchPaidSignUpOff(harness);
		const challenge = await harness.call("POST", "/api/login", {
			body: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
		});
		expect(challenge.status).toBe(200);
		expect(await challenge.json()).toEqual({
			ok: true,
			twoFactorRequired: true,
			challengeToken: expect.any(String),
		});
		expect(challenge.headers.get("set-cookie")).toBeNull();
	});
});

describe("GET /api/me and invitation acceptance with the flag OFF", () => {
	it("returns the base /api/me keys and only the permissions that exist without paid sign-up", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const me = (await json(
			await request(app, "/api/me", { headers: { cookie } }),
		)) as Record<string, unknown>;
		expect(Object.keys(me).sort()).toEqual(
			[...baseMeKeys, "permissions"].sort(),
		);
		expect(me.permissions).toEqual(
			expect.arrayContaining([
				"inviteAndManageUsers",
				"manageOrganizations",
				"manageRoles",
				"manageTenantSettings",
			]),
		);
		for (const key of [
			"manageContract",
			"exportTenantData",
			"manageIdentityProvider",
			"viewAuditLog",
		])
			expect(me.permissions).not.toContain(key);
	});

	it("answers an invitation acceptance with the base body", async () => {
		const app = makeApp();
		const { cookie } = await login(app);
		const created = await request(app, "/api/users", {
			method: "POST",
			...authenticatedBody(cookie, {
				name: "Invitee Example",
				email: "invitee@example.com",
				organizationIds: [],
				grants: [],
			}),
		});
		const token = (await json(created)).invitationPath.split("/").pop();
		const accepted = await request(app, "/api/invitations/accept", {
			method: "POST",
			...body({ invitationToken: token, password: "InvitationPassword-2026" }),
		});
		expect(accepted.status).toBe(201);
		expect(await json(accepted)).toEqual({
			ok: true,
			userId: expect.any(String),
		});
	});
});

describe("paid sign-up flag ON", () => {
	let harness: PaidSaasHarness;

	beforeEach(() => {
		harness = createPaidSaasHarness();
		harness.start();
	});

	afterEach(() => harness.stop());

	it("writes an audit row for a successful mutation", async () => {
		await harness.signUpOwner();
		const cookie = await harness.loginOwner();
		const before = auditRowCount(harness);
		const logout = await harness.call("POST", "/api/logout", { cookie });
		expect(logout.status).toBe(204);
		expect(auditRowCount(harness)).toBeGreaterThan(before);
	});

	it("fails naming the SES binding when it is missing", async () => {
		delete environmentOf(harness).SES_REGION;
		let outcome: string;
		try {
			const response = await harness.call("POST", "/api/sign-up/email", {
				body: { email: "applicant@example.com" },
			});
			outcome = `${response.status} ${await response.text()}`;
		} catch (error) {
			outcome = String(error);
		}
		expect(outcome).toContain("SES_REGION");
	});
});
