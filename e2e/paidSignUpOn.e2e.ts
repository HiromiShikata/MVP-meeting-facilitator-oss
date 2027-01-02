import { expect, test } from "@playwright/test";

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

	test("login links reach the password reset and sign-up screens", async ({
		page,
	}) => {
		await page.goto("/login");
		await page.getByRole("link", { name: "パスワードを忘れた場合" }).click();
		await expect(page).toHaveURL(/\/password-reset$/);
		await expect(page.getByText("ページが見つかりません")).toHaveCount(0);
		await page.goto("/login");
		await page.getByRole("link", { name: "新規登録" }).click();
		await expect(page).toHaveURL(/\/signup$/);
		await expect(page.getByLabel("会社名")).toBeVisible();
	});

	test("the pricing and legal screens open", async ({ page }) => {
		await page.goto("/pricing");
		await expect(page.getByRole("heading", { name: "料金" })).toBeVisible();
		await page.goto("/terms");
		await expect(page.getByText("ページが見つかりません")).toHaveCount(0);
	});
});

test.describe("signed in", () => {
	test("the settings menu lists the paid entries and each one opens", async ({
		page,
	}) => {
		await page.goto("/kakuu/meetings?q=&status=&organization=");
		await openNavigation(page);
		const navigation = page.getByRole("navigation", { name: "サイドバー" });
		for (const label of paidEntries) {
			await expect(navigation.getByRole("link", { name: label })).toBeVisible();
		}
		for (const label of paidEntries) {
			await openNavigation(page);
			await navigation.getByRole("link", { name: label }).click();
			await expect(page.getByText("ページが見つかりません")).toHaveCount(0);
			await expect(page.getByRole("heading").first()).toBeVisible();
		}
	});

	test("a button inside a dialog can be clicked above the overlay", async ({
		page,
	}) => {
		await page.goto("/kakuu/meetings?q=&status=&organization=");
		await openNavigation(page);
		await page
			.getByRole("navigation", { name: "サイドバー" })
			.getByRole("link", { name: "ユーザー", exact: true })
			.click();
		await expect(page.getByRole("heading", { name: "ユーザー" })).toBeVisible();
		await page.getByRole("button", { name: "招待", exact: true }).click();
		const dialog = page.getByRole("dialog");
		await expect(dialog.getByText("ユーザーを招待")).toBeVisible();
		await dialog
			.getByRole("button", { name: "キャンセル", exact: true })
			.click();
		await expect(page.getByRole("dialog")).toHaveCount(0);
	});

	test("keeps a visible gap between the account name and user button at desktop width", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 844 });
		await page.goto("/kakuu/meetings?q=&status=&organization=");

		const accountMenu = page.locator(".header-bar .account-menu");
		const accountName = accountMenu.locator(":scope > span");
		const userButton = page.getByRole("button", { name: "ユーザー" });
		await expect(accountName).toBeVisible();
		await expect(userButton).toBeVisible();
		const nameBox = await accountName.boundingBox();
		const buttonBox = await userButton.boundingBox();
		expect(nameBox).not.toBeNull();
		expect(buttonBox).not.toBeNull();
		if (nameBox === null || buttonBox === null) return;
		const gap = buttonBox.x - (nameBox.x + nameBox.width);
		expect(gap).toBeGreaterThanOrEqual(8);
	});
});
