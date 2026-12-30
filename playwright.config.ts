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
const persistDir = mkdtempSync(join(tmpdir(), "facilitator-mvp-e2e-"));
process.env.E2E_PERSIST_DIR = persistDir;
const secretEncryptionKey = randomBytes(32).toString("base64url");
const codeHashKey = randomBytes(32).toString("base64url");

export default defineConfig({
	testDir: "./e2e",
	testMatch: "**/*.e2e.ts",
	timeout: 180000,
	workers: 1,
	globalSetup: "./e2e/global-setup.ts",
	use: { baseURL, headless: true, viewport: { width: 390, height: 844 } },
	webServer: {
		command: `npm run web:build && wrangler dev --local --enable-containers=false --persist-to ${persistDir} --var BOT_API_TOKEN:test-bot-token --var MEETING_BOT_ADDRESS:meeting@kakuu.example --var MEETING_BOT_ACCOUNT:kakuu-bot --var SECRET_ENCRYPTION_KEY:${secretEncryptionKey} --var CODE_HASH_KEY:${codeHashKey} --var MAIL_SENDER:console --var SES_REGION:ap-northeast-1 --var SES_ACCESS_KEY_ID:test-ses-access-id --var SES_SECRET_ACCESS_KEY:e2e-ses-secret --var MAIL_FROM_ADDRESS:no-reply@example.com --var OPERATOR_EMAIL:operator@example.com --port ${port}`,
		url: `${baseURL}/login`,
		reuseExistingServer: false,
		timeout: 120000,
		env: {
			SEED_SUPERADMIN_EMAIL: process.env.SEED_SUPERADMIN_EMAIL,
			SEED_SUPERADMIN_PASSWORD: process.env.SEED_SUPERADMIN_PASSWORD,
			SEED_TENANT_COMPANY_NAME: process.env.SEED_TENANT_COMPANY_NAME,
			SEED_TENANT_SLUG: process.env.SEED_TENANT_SLUG,
			SEED_TENANT_MAIL_DOMAIN: process.env.SEED_TENANT_MAIL_DOMAIN,
			E2E_PERSIST_DIR: persistDir,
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
		},
	},
});
