import { expect, test } from "@playwright/test";
import { join } from "node:path";

const paidEntries = [
	"契約と支払い",
	"データのエクスポート",
	"セキュリティ",
	"SSO",
	"監査ログ",
];

async function openNavigation(page: import("@playwright/test").Page) {
	const menu = page.getByRole("button", { name: "メニュー" });
	await expect(menu).toBeVisible();
	if ((await menu.getAttribute("aria-expanded")) !== "true") await menu.click();
	await expect(
		page.getByRole("navigation", { name: "サイドバー" }),
	).toBeVisible();
}

test.describe("anonymous", () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test("the login page offers no paid entries", async ({ page }) => {
		await page.goto("/login");
		await expect(
			page.getByRole("button", { name: "ログイン", exact: true }),
		).toBeVisible();
		await expect(
			page.getByRole("link", { name: "パスワードを忘れた場合" }),
		).toHaveCount(0);
		await expect(page.getByRole("link", { name: "新規登録" })).toHaveCount(0);
		await expect(
			page.getByRole("button", { name: "会社の SSO でログイン" }),
		).toHaveCount(0);
	});

	test("paid screens show the same card as an unknown address", async ({
		page,
	}) => {
		for (const path of ["/pricing", "/signup", "/password-reset", "/terms"]) {
			await page.goto(path);
			await expect(page.getByText("ページが見つかりません")).toBeVisible();
		}
		await page.goto("/no-such-page");
		await expect(page.getByText("ページが見つかりません")).toBeVisible();
	});
});

test.describe("signed in", () => {
	test.use({ storageState: join(process.cwd(), "e2e", "auth-state.json") });

	test("the settings menu lists no paid entries", async ({ page }) => {
		await page.goto("/kakuu/meetings?q=&status=&organization=");
		await openNavigation(page);
		const navigation = page.getByRole("navigation", { name: "サイドバー" });
		await expect(
			navigation.getByRole("link", { name: "テナント", exact: true }),
		).toBeVisible();
		for (const label of paidEntries) {
			await expect(navigation.getByRole("link", { name: label })).toHaveCount(
				0,
			);
		}
	});

	test("paid settings addresses show the unknown-address card when logged in", async ({
		page,
	}) => {
		await page.goto("/kakuu/meetings?q=&status=&organization=");
		for (const path of [
			"/kakuu/settings/billing",
			"/kakuu/settings/data-export",
			"/kakuu/settings/security",
			"/kakuu/settings/sso",
			"/kakuu/settings/audit-log",
		]) {
			await page.goto(path);
			await expect(page.getByText("ページが見つかりません")).toBeVisible();
		}
	});

	test("paid API paths answer like an unknown API path", async ({
		request,
	}) => {
		const unknown = await request.get("/api/no-such-route");
		expect(unknown.status()).toBe(404);
		for (const [method, path] of [
			["get", "/api/billing"],
			["get", "/api/plan"],
			["get", "/api/tenant/audit-logs"],
			["get", "/api/tenant/identity-provider"],
			["post", "/api/password-reset"],
		] as const) {
			const response = await request[method](path);
			expect(response.status()).toBe(unknown.status());
		}
	});
});
