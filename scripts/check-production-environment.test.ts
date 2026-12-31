import { execFile } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import {
	customDomainOf,
	deployVariablesOf,
	mailSenderOverrideNames,
	paidSignUpEnabledInProduction,
	productionEnvironmentFindings,
	readProductionEnvironment,
	workerScriptNameOf,
} from "./check-production-environment.mjs";
import {
	alwaysRequiredEnvironmentNames,
	paidSignUpRequiredEnvironmentNames,
} from "./required-worker-environment.mjs";

const execFileAsync = promisify(execFile);
const requiredSecrets = [
	"SECRET_ENCRYPTION_KEY",
	"BOT_API_TOKEN",
	"BOT_PROFILE_ENCRYPTION_KEY",
	"OPENAI_API_KEY",
];
const paidSecrets = [
	"CODE_HASH_KEY",
	"SES_ACCESS_KEY_ID",
	"SES_SECRET_ACCESS_KEY",
	"OPERATOR_EMAIL",
	"STRIPE_SECRET_KEY",
	"STRIPE_WEBHOOK_SECRET",
];
const requiredDeployVariables = {
	APP_BASE_URL: "https://app.example.test",
	SES_REGION: "us-east-1",
	MAIL_FROM_ADDRESS: "mail@example.test",
	PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "1000",
	PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1100",
	PAID_PLAN_INCLUDED_MEETING_MINUTES: "60",
	PAID_PLAN_STRIPE_PRICE_ID: "price_test",
	PAID_PLAN_STRIPE_TAX_RATE_ID: "tax_test",
	VOICE_COST_LIMIT_USD: "10",
};

describe("paidSignUpEnabledInProduction", () => {
	it.each([
		{ value: "true", expected: true },
		{ value: "1", expected: true },
		{ value: "false", expected: false },
		{ value: "0", expected: false },
		{ value: "invited", expected: true },
		{ value: "", expected: false },
	])(
		"reads the plain-text switch value $value as $expected",
		({ value, expected }) => {
			expect(
				paidSignUpEnabledInProduction({ PAID_SIGN_UP_ENABLED: value }),
			).toBe(expected);
		},
	);

	it("treats an absent switch as off", () => {
		expect(paidSignUpEnabledInProduction({})).toBe(false);
	});

	it("rejects a switch value the Worker would also reject", () => {
		expect(() =>
			paidSignUpEnabledInProduction({ PAID_SIGN_UP_ENABLED: "yes" }),
		).toThrow(
			'PAID_SIGN_UP_ENABLED must be "true", "1", "false", "0", "invited" or empty',
		);
	});
});

describe("productionEnvironmentFindings", () => {
	it.each([
		{
			name: "passes when every always-required name is registered and paid sign-up is off",
			secretNames: requiredSecrets,
			deployVariables: requiredDeployVariables,
			expectedMissing: [],
		},
		{
			name: "names the missing always-required value",
			secretNames: [...requiredSecrets, ...paidSecrets],
			deployVariables: {
				...requiredDeployVariables,
				SES_REGION: undefined,
				PAID_SIGN_UP_ENABLED: "true",
			},
			expectedMissing: ["SES_REGION"],
		},
		{
			name: "names every missing paid value when the plain-text switch is on",
			secretNames: requiredSecrets,
			deployVariables: { PAID_SIGN_UP_ENABLED: "true" },
			expectedMissing: [
				...Object.keys(requiredDeployVariables),
				...paidSecrets,
			],
		},
		{
			name: "passes with the paid values registered and the switch on",
			secretNames: [...requiredSecrets, ...paidSecrets],
			deployVariables: {
				...requiredDeployVariables,
				PAID_SIGN_UP_ENABLED: "true",
			},
			expectedMissing: [],
		},
		{
			name: "requires the invited email secret only for invited sign-up",
			secretNames: [...requiredSecrets, ...paidSecrets],
			deployVariables: {
				...requiredDeployVariables,
				PAID_SIGN_UP_ENABLED: "invited",
			},
			expectedMissing: ["PAID_SIGN_UP_INVITED_EMAILS"],
		},
	])("$name", ({ secretNames, deployVariables, expectedMissing }) => {
		expect(
			productionEnvironmentFindings({
				secretNames,
				registeredNames: [],
				plainTextValues: {},
				deployVariables,
			}).missing,
		).toEqual(expectedMissing);
	});
});

describe("production deployment contract", () => {
	const deployVariables = {
		APP_BASE_URL: "https://facilitator.uminoseisaku.com",
		SES_REGION: "us-east-1",
		MAIL_FROM_ADDRESS: "mail@example.test",
		PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "1000",
		PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1100",
		PAID_PLAN_INCLUDED_MEETING_MINUTES: "60",
		PAID_PLAN_STRIPE_PRICE_ID: "price_test",
		PAID_PLAN_STRIPE_TAX_RATE_ID: "tax_test",
		VOICE_COST_LIMIT_USD: "10.5",
		PAID_SIGN_UP_ENABLED: "true",
		FACILITATOR_URL: "https://facilitator.uminoseisaku.com",
	};
	const secretNames = [
		"SECRET_ENCRYPTION_KEY",
		"BOT_API_TOKEN",
		"BOT_PROFILE_ENCRYPTION_KEY",
		"OPENAI_API_KEY",
		"CODE_HASH_KEY",
		"SES_ACCESS_KEY_ID",
		"SES_SECRET_ACCESS_KEY",
		"OPERATOR_EMAIL",
		"STRIPE_SECRET_KEY",
		"STRIPE_WEBHOOK_SECRET",
	];

	it("reads the production route and vars", async () => {
		const toml = await (await import("node:fs/promises")).readFile(
			"wrangler.toml",
			"utf8",
		);
		expect(customDomainOf(toml)).toBe("facilitator.uminoseisaku.com");
		expect(deployVariablesOf(toml)).toEqual({});
	});

	it("requires deploy variables instead of stale Worker plain text", () => {
		const finding = productionEnvironmentFindings({
			secretNames,
			registeredNames: [],
			plainTextValues: deployVariables,
			deployVariables: {},
			customDomain: null,
		});
		expect(finding.missing).toEqual(Object.keys(requiredDeployVariables));
	});

	it("reports all missing, conflicting, invalid, and MAIL_SENDER names", () => {
		const finding = productionEnvironmentFindings({
			secretNames: [...secretNames, "APP_BASE_URL", "MAIL_SENDER"],
			registeredNames: ["MAIL_SENDER"],
			plainTextValues: { MAIL_SENDER: "console" },
			deployVariables: {
				...deployVariables,
				PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1099",
				PAID_SIGN_UP_ENABLED: "yes",
			},
			customDomain: "facilitator.uminoseisaku.com",
		});
		expect(finding.conflicting).toEqual(
			expect.arrayContaining(["APP_BASE_URL"]),
		);
		expect(finding.invalid).toEqual(
			expect.arrayContaining([
				"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
				"PAID_SIGN_UP_ENABLED",
			]),
		);
		expect(finding.mailSenderOverride).toEqual(["MAIL_SENDER"]);
	});
});

describe("workerScriptNameOf", () => {
	it.each([
		{
			toml: 'name = "facilitator-mvp"\nmain = "worker.ts"\n',
			expected: "facilitator-mvp",
		},
		{ toml: '[assets]\nname = "other"\n', expected: null },
	])("reads the top-level worker name from $toml", ({ toml, expected }) => {
		if (expected === null) expect(() => workerScriptNameOf(toml)).toThrow();
		else expect(workerScriptNameOf(toml)).toBe(expected);
	});
});

describe("check-production-environment command", () => {
	it("stops before any network call and names the missing credentials", async () => {
		const directory = await mkdtemp(join(tmpdir(), "facilitator-env-check-"));
		const path = join(directory, "wrangler.toml");
		await writeFile(path, 'name = "facilitator-mvp"\n');
		const failure = await execFileAsync(
			"node",
			["scripts/check-production-environment.mjs", path],
			{ env: { PATH: process.env.PATH ?? "" } },
		).catch((error: { code: number; stderr: string }) => error);
		expect(failure.code).toBe(1);
		expect(failure.stderr).toContain(
			"Missing required values: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID",
		);
	});
});

describe("mailSenderOverrideNames", () => {
	it.each([
		{ registeredNames: [], plainTextValues: {}, expected: [] },
		{
			registeredNames: ["MAIL_SENDER"],
			plainTextValues: {},
			expected: ["MAIL_SENDER"],
		},
		{
			registeredNames: [],
			plainTextValues: { MAIL_SENDER: "console" },
			expected: ["MAIL_SENDER"],
		},
	])(
		"reports MAIL_SENDER when production registers it: $expected",
		({ registeredNames, plainTextValues, expected }) => {
			expect(
				mailSenderOverrideNames({ registeredNames, plainTextValues }),
			).toEqual(expected);
		},
	);
});

const productionAccount = {
	token: "test-token",
	accountId: "test-account",
	scriptName: "facilitator-mvp",
};
const fetchAnswering = (status: number, body: unknown) => async () =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
const workerNotDeployedBody = {
	success: false,
	result: null,
	errors: [
		{ code: 10007, message: "This Worker does not exist on your account." },
	],
};

describe("readProductionEnvironment", () => {
	it("reads a Worker that is not deployed yet as having no registered names", async () => {
		const production = await readProductionEnvironment({
			fetchFunction: fetchAnswering(404, workerNotDeployedBody),
			...productionAccount,
		});
		expect(production).toEqual({
			secretNames: [],
			registeredNames: [],
			plainTextValues: {},
		});
	});

	it("reports required values missing when the Worker is not deployed yet", async () => {
		const production = await readProductionEnvironment({
			fetchFunction: fetchAnswering(404, workerNotDeployedBody),
			...productionAccount,
		});
		expect(
			productionEnvironmentFindings({ ...production, deployVariables: {} })
				.missing,
		).toEqual([
			...Object.keys(requiredDeployVariables),
			"SECRET_ENCRYPTION_KEY",
			"BOT_API_TOKEN",
			"BOT_PROFILE_ENCRYPTION_KEY",
			"OPENAI_API_KEY",
		]);
	});

	it.each([
		{
			status: 404,
			body: {
				success: false,
				result: null,
				errors: [{ code: 10000, message: "x" }],
			},
		},
		{
			status: 403,
			body: {
				success: false,
				result: null,
				errors: [{ code: 10000, message: "x" }],
			},
		},
		{ status: 500, body: { success: false, result: null, errors: [] } },
	])(
		"fails with the path and status $status when the body is not the not-deployed answer",
		async ({ status, body }) => {
			await expect(
				readProductionEnvironment({
					fetchFunction: fetchAnswering(status, body),
					...productionAccount,
				}),
			).rejects.toThrow(
				`Cloudflare API /accounts/test-account/workers/scripts/facilitator-mvp/secrets failed with status ${status}`,
			);
		},
	);
});

describe("productionEnvironmentFindings with empty plain text values", () => {
	const everyRequiredName = [
		...alwaysRequiredEnvironmentNames,
		...paidSignUpRequiredEnvironmentNames,
	];

	it.each([
		{
			name: "reports an empty required value while paid sign-up is on",
			plainTextValues: { PAID_SIGN_UP_ENABLED: "true", APP_BASE_URL: "" },
			expected: ["APP_BASE_URL"],
		},
		{
			name: "accepts a non-empty required value while paid sign-up is on",
			plainTextValues: {
				PAID_SIGN_UP_ENABLED: "true",
				APP_BASE_URL: "https://app.example.test",
			},
			expected: [],
		},
		{
			name: "requires deploy variables while paid sign-up is off",
			plainTextValues: { PAID_SIGN_UP_ENABLED: "false", APP_BASE_URL: "" },
			expected: ["APP_BASE_URL"],
		},
	])("$name", ({ plainTextValues, expected }) => {
		const deployVariables = { ...requiredDeployVariables, ...plainTextValues };
		expect(
			productionEnvironmentFindings({
				secretNames: [...requiredSecrets, ...paidSecrets],
				deployVariables,
				registeredNames: [...everyRequiredName, "PAID_SIGN_UP_ENABLED"],
				plainTextValues,
			}).missing,
		).toEqual(expected);
	});
});
