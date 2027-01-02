import { defineConfig } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const superAdminPassword =
	process.env.E2E_SUPERADMIN_PASSWORD ?? `e2e-${crypto.randomUUID()}`;
process.env.E2E_SUPERADMIN_PASSWORD = superAdminPassword;
process.env.SEED_SUPERADMIN_PASSWORD = superAdminPassword;
process.env.E2E_SUPERADMIN_EMAIL ??= "aoyama.hanako@platform.example";
process.env.SEED_SUPERADMIN_EMAIL = process.env.E2E_SUPERADMIN_EMAIL;
process.env.SEED_TENANT_COMPANY_NAME ??= "架空商事株式会社";
process.env.SEED_TENANT_SLUG ??= "kakuu";
process.env.SEED_TENANT_MAIL_DOMAIN ??= "kakuu.example";

const findFreePort = (): number =>
	Number(
		execFileSync(
			process.execPath,
			[
				"-e",
				"const net=require('node:net'); const server=net.createServer(); server.listen(0,'127.0.0.1',()=>{process.stdout.write(String(server.address().port)); server.close();});",
			],
			{ encoding: "utf8" },
		),
	);
const port = process.env.E2E_PORT
	? Number(process.env.E2E_PORT)
	: findFreePort();
process.env.E2E_PORT = String(port);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}`;
process.env.E2E_BASE_URL = baseURL;
const persistDir =
	process.env.E2E_PERSIST_DIR ??
	mkdtempSync(join(tmpdir(), "facilitator-mvp-e2e-"));
process.env.E2E_PERSIST_DIR = persistDir;
const paidPort = process.env.E2E_PAID_PORT
	? Number(process.env.E2E_PAID_PORT)
	: findFreePort();
process.env.E2E_PAID_PORT = String(paidPort);
const paidBaseURL = `http://localhost:${paidPort}`;
process.env.E2E_PAID_BASE_URL = paidBaseURL;
const paidPersistDir =
	process.env.E2E_PAID_PERSIST_DIR ??
	mkdtempSync(join(tmpdir(), "facilitator-mvp-e2e-paid-"));
process.env.E2E_PAID_PERSIST_DIR = paidPersistDir;
const secretEncryptionKey = randomBytes(32).toString("base64url");
const codeHashKey = randomBytes(32).toString("base64url");

const sharedEnvironment = {
	SEED_SUPERADMIN_EMAIL: process.env.SEED_SUPERADMIN_EMAIL,
	SEED_SUPERADMIN_PASSWORD: process.env.SEED_SUPERADMIN_PASSWORD,
	SEED_TENANT_COMPANY_NAME: process.env.SEED_TENANT_COMPANY_NAME,
	SEED_TENANT_SLUG: process.env.SEED_TENANT_SLUG,
	SEED_TENANT_MAIL_DOMAIN: process.env.SEED_TENANT_MAIL_DOMAIN,
	BOT_ACCOUNT: "facilitator-e2e",
	MEETING_BOT_ADDRESS: "meeting@kakuu.example",
	MEETING_BOT_ACCOUNT: "kakuu-bot",
	VOICE_COST_LIMIT_USD: "0.01",
	SECRET_ENCRYPTION_KEY: secretEncryptionKey,
	CODE_HASH_KEY: codeHashKey,
	SES_REGION: "ap-northeast-1",
	SES_ACCESS_KEY_ID: "test-ses-access-id",
	SES_SECRET_ACCESS_KEY: "e2e-ses-secret",
	MAIL_FROM_ADDRESS: "no-reply@example.com",
	OPERATOR_EMAIL: "operator@example.com",
};

const sharedWranglerVars = `--var FACILITATOR_ENABLED:true --var BOT_API_TOKEN:test-bot-token --var MEETING_BOT_ADDRESS:meeting@kakuu.example --var MEETING_BOT_ACCOUNT:kakuu-bot --var SECRET_ENCRYPTION_KEY:${secretEncryptionKey} --var CODE_HASH_KEY:${codeHashKey} --var MAIL_SENDER:console --var SES_REGION:ap-northeast-1 --var SES_ACCESS_KEY_ID:test-ses-access-id --var SES_SECRET_ACCESS_KEY:e2e-ses-secret --var MAIL_FROM_ADDRESS:no-reply@example.com --var OPERATOR_EMAIL:operator@example.com`;

const paidSignUpWranglerVars = `--var PAID_SIGN_UP_ENABLED:true --var APP_BASE_URL:${paidBaseURL} --var STRIPE_SECRET_KEY:sk_test_e2e --var STRIPE_WEBHOOK_SECRET:whsec_e2e_placeholder --var PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN:1000 --var PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN:1100 --var PAID_PLAN_INCLUDED_MEETING_MINUTES:600 --var PAID_PLAN_STRIPE_PRICE_ID:price_e2e_placeholder --var PAID_PLAN_STRIPE_TAX_RATE_ID:txr_e2e_placeholder`;
const closedPort = process.env.E2E_CLOSED_PORT
	? Number(process.env.E2E_CLOSED_PORT)
	: findFreePort();
process.env.E2E_CLOSED_PORT = String(closedPort);
process.env.E2E_CLOSED_BASE_URL = `http://localhost:${closedPort}`;
const closedPersistDir = mkdtempSync(
	join(tmpdir(), "facilitator-mvp-e2e-closed-"),
);

export default defineConfig({
	testDir: "./e2e",
	testMatch: "**/*.e2e.ts",
	timeout: 180000,
	workers: 1,
	globalSetup: "./e2e/global-setup.ts",
	projects: [
		{
			name: "paid-sign-up-off",
			testIgnore: ["**/paidSignUpOn.e2e.ts", "**/paidSignUpOnCapReason.e2e.ts"],
			use: { baseURL, headless: true, viewport: { width: 390, height: 844 } },
		},
		{
			name: "paid-sign-up-on",
			testMatch: ["**/paidSignUpOn.e2e.ts", "**/paidSignUpOnCapReason.e2e.ts"],
			use: {
				baseURL: paidBaseURL,
				headless: true,
				viewport: { width: 390, height: 844 },
				storageState: join(
					process.cwd(),
					"e2e",
					"auth-state-paid-sign-up-on.json",
				),
			},
		},
	],
	webServer: [
		{
			command: `npm run web:build && wrangler dev --local --enable-containers=false --persist-to ${persistDir} ${sharedWranglerVars} --port ${port}`,
			url: `${baseURL}/login`,
			reuseExistingServer: false,
			timeout: 120000,
			env: {
				...sharedEnvironment,
				E2E_PERSIST_DIR: persistDir,
			},
		},
		{
			command: `wrangler dev --local --enable-containers=false --persist-to ${paidPersistDir} ${sharedWranglerVars} ${paidSignUpWranglerVars} --port ${paidPort}`,
			url: `${paidBaseURL}/login`,
			reuseExistingServer: false,
			timeout: 120000,
			env: {
				...sharedEnvironment,
				E2E_PERSIST_DIR: paidPersistDir,
				PAID_SIGN_UP_ENABLED: "true",
				APP_BASE_URL: paidBaseURL,
				STRIPE_SECRET_KEY: "sk_test_e2e",
				STRIPE_WEBHOOK_SECRET: "whsec_e2e_placeholder",
				PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "1000",
				PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1100",
				PAID_PLAN_INCLUDED_MEETING_MINUTES: "600",
				PAID_PLAN_STRIPE_PRICE_ID: "price_e2e_placeholder",
				PAID_PLAN_STRIPE_TAX_RATE_ID: "txr_e2e_placeholder",
			},
		},
		{
			command: `wrangler dev --local --enable-containers=false --persist-to ${closedPersistDir} --var BOT_API_TOKEN:test-bot-token --port ${closedPort}`,
			port: closedPort,
			reuseExistingServer: false,
			timeout: 120000,
		},
	],
});
