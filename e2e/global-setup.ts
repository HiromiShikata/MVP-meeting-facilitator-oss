import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

type Target = {
	persistDir: string;
	baseURL: string;
	authStatePath: string;
};

async function prepareTarget({ persistDir, baseURL, authStatePath }: Target) {
	execFileSync(
		"npx",
		[
			"wrangler",
			"d1",
			"migrations",
			"apply",
			"facilitator-mvp",
			"--local",
			"--persist-to",
			persistDir,
		],
		{ stdio: "inherit" },
	);
	execFileSync(process.execPath, ["scripts/seed.mjs"], {
		stdio: "inherit",
		env: { ...process.env, E2E_PERSIST_DIR: persistDir },
	});
	const browser = await chromium.launch();
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto(`${baseURL}/login`);
	await page
		.getByLabel("メール")
		.fill(process.env.E2E_SUPERADMIN_EMAIL as string);
	await page
		.getByLabel("パスワード")
		.fill(process.env.E2E_SUPERADMIN_PASSWORD as string);
	await page.getByRole("button", { name: "ログイン", exact: true }).click();
	await page.waitForURL((url) => !url.pathname.endsWith("/login"));
	await context.storageState({ path: authStatePath });
	const authState = await readFile(authStatePath, "utf8");
	await writeFile(
		authStatePath,
		`${JSON.stringify(JSON.parse(authState), null, "\t")}\n`,
	);
	await browser.close();
}

export default async function globalSetup() {
	const persistDir = process.env.E2E_PERSIST_DIR;
	if (!persistDir) throw new Error("E2E_PERSIST_DIR is required");
	const paidPersistDir = process.env.E2E_PAID_PERSIST_DIR;
	if (!paidPersistDir) throw new Error("E2E_PAID_PERSIST_DIR is required");
	const e2eDir = join(process.cwd(), "e2e");
	await prepareTarget({
		persistDir,
		baseURL: process.env.E2E_BASE_URL as string,
		authStatePath: join(e2eDir, "auth-state.json"),
	});
	await prepareTarget({
		persistDir: paidPersistDir,
		baseURL: process.env.E2E_PAID_BASE_URL as string,
		authStatePath: join(e2eDir, "auth-state-paid-sign-up-on.json"),
	});
}
