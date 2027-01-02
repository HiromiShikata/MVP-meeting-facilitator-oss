import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { join } from "node:path";

const execFileAsync = promisify(execFile);
test.use({
	storageState: join(process.cwd(), "e2e", "auth-state.json"),
});

async function assertNoHorizontalOverflow(
	page: import("@playwright/test").Page,
) {
	await expect(
		page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
	).resolves.toBe(true);
}

async function openMobileNavigation(page: import("@playwright/test").Page) {
	const menu = page.getByRole("button", { name: "メニュー" });
	await expect(menu).toHaveAttribute("aria-expanded", "false");
	await menu.click();
	await expect(
		page.getByRole("navigation", { name: "サイドバー" }),
	).toBeVisible();
}

test("runs one replayed meeting through the bot and edits its visible records", async ({
	page,
}) => {
	const botToken = "test-bot-token";
	const invitation = await page.request.put(
		`/api/bot/invitations/e2e-${Date.now()}`,
		{
			headers: { authorization: `Bearer ${botToken}` },
			data: {
				tenantSlug: "kakuu",
				title: "社内の試験の会議 E2E",
				startsAt: "2026-12-25T20:49:50Z",
				endsAt: "2026-12-25T20:54:50Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				organizerEmail: "aoyama.hanako@platform.example",
				attendees: [
					{ email: "meeting@kakuu.example", displayName: null },
					{
						email: "shiraishi.misaki@kakuu.example",
						displayName: "白石美咲",
					},
				],
				cancelled: false,
			},
		},
	);
	expect(invitation.status()).toBe(200);
	const { meetingId } = await invitation.json();
	await execFileAsync(
		process.execPath,
		["scripts/bot-runner.mjs", "run", meetingId],
		{
			env: {
				...process.env,
				OPENAI_API_KEY: "e2e-dummy-key",
				FACILITATOR_URL: process.env.E2E_BASE_URL ?? "http://localhost:8787",
				BOT_API_TOKEN: botToken,
				BOT_ACCOUNT: "kakuu-bot",
				BOT_COMMAND: `node ${process.cwd()}/e2e/fixtures/replay-bot.mjs`,
				VOICE_COST_LIMIT_USD: "0.01",
			},
		},
	);
	await page.goto("/kakuu/meetings?q=&status=&organization=");
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "会議", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "会議", exact: true }),
	).toBeVisible();
	await assertNoHorizontalOverflow(page);
	await page
		.getByRole("link", { name: "社内の試験の会議 E2E", exact: true })
		.click();
	await expect(page.getByRole("tab", { name: "議事録" })).toBeVisible();
	await expect(page.getByRole("tab", { name: "文字起こし" })).toBeVisible();
	await expect(page.getByRole("tab", { name: "同意" })).toBeVisible();
	await page.getByRole("tab", { name: "同意", exact: true }).click();
	const consentRow = page
		.getByRole("row")
		.filter({ hasText: "録画と文字起こし" });
	await expect(
		consentRow.locator('td[data-label="尋ねた文"]'),
	).not.toContainText("はい");
	await expect(consentRow.locator('td[data-label="回答"]')).toContainText(
		"はい",
	);
	await expect(
		page.getByRole("tab", { name: "同意", exact: true }),
	).toHaveCount(1);
	await assertNoHorizontalOverflow(page);
	await page.getByRole("tab", { name: "議事録", exact: true }).click();
	await page.getByRole("button", { name: "下書きを作る", exact: true }).click();
	await expect(page.getByText(/生成に失敗|下書き/)).toBeVisible();
	await page.getByRole("button", { name: "編集", exact: true }).click();
	await page.getByLabel("要約").fill("青山花子が議事録を記録する");
	await page.getByRole("button", { name: "保存", exact: true }).click();
	await openMobileNavigation(page);
	await page
		.getByRole("link", { name: "ファシリテーター", exact: true })
		.click();
	await assertNoHorizontalOverflow(page);
	await page
		.getByRole("link", { name: "ファシリテーションボット", exact: true })
		.click();
	await page.getByRole("tab", { name: "基本" }).click();
	await page.getByLabel("名前").fill("ファシリテーションボット（更新）");
	await page.getByRole("button", { name: "保存", exact: true }).click();
	await page.reload();
	await expect(page.getByLabel("名前")).toHaveValue(
		"ファシリテーションボット（更新）",
	);
	await assertNoHorizontalOverflow(page);
});
