import { defineConfig } from "@playwright/test";
import { execFileSync } from "node:child_process";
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
	use: { baseURL, headless: true, viewport: { width: 390, height: 844 } },
	webServer: [
		{
			command: `npm run web:build && wrangler dev --local --enable-containers=false --persist-to ${persistDir} --var FACILITATOR_ENABLED:true --var BOT_API_TOKEN:test-bot-token --var MEETING_BOT_ADDRESS:meeting@kakuu.example --var MEETING_BOT_ACCOUNT:kakuu-bot --port ${port}`,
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
