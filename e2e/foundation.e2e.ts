import { expect, test } from "@playwright/test";
import { join } from "node:path";

test.use({
	storageState: join(process.cwd(), "e2e", "auth-state.json"),
});

async function login(page: import("@playwright/test").Page) {
	await page.goto("/kakuu/meetings?q=&status=&organization=");
	await expect(page).toHaveURL(/\/kakuu\/meetings\?q=&status=&organization=/);
}

async function saveAndWaitForSuccess(
	page: import("@playwright/test").Page,
	button: import("@playwright/test").Locator,
	path: RegExp,
) {
	const [response] = await Promise.all([
		page.waitForResponse(
			(response) =>
				path.test(new URL(response.url()).pathname) &&
				["POST", "PUT", "PATCH"].includes(response.request().method()),
		),
		button.click(),
	]);
	expect(response.ok()).toBe(true);
}

async function assertMobileLayout(page: import("@playwright/test").Page) {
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

async function assertHeaderForViewport(page: import("@playwright/test").Page) {
	const header = page.getByRole("banner");
	const isPhone = (await page.evaluate(() => window.innerWidth)) === 390;
	if (isPhone) {
		await expect(header.locator(".tenant-name")).toBeHidden();
		await expect(header.locator(".account-menu > span")).toBeHidden();
		await expect(
			header.getByRole("button", { name: "ユーザー" }),
		).toBeVisible();
		return;
	}
	await expect(header.locator(".tenant-name")).toBeVisible();
	await expect(header.locator(".account-menu > span")).toBeVisible();
}

test("covers every foundation screen and mobile navigation", async ({
	page,
	browser,
}) => {
	const runId = Date.now().toString(36);
	const organizationName = `開発${runId}`;
	const invitedUserEmail = `shiraishi.misaki+e2e${runId}@kakuu.example`;
	const roleName = `会議記録閲覧${runId}`;
	const tenantCompanyName = `テストテナント${runId}`;
	const tenantSlug = `test-tenant-${runId}`;

	await login(page);
	await expect(page).toHaveURL(/\/kakuu\/meetings\?q=&status=&organization=/);
	await assertHeaderForViewport(page);
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "組織", exact: true }).click();
	await expect(page).toHaveURL(/\/kakuu\/settings\/organizations$/);
	await expect(
		page.getByRole("heading", { name: "組織", exact: true }),
	).toBeVisible();
	const organizationRow = page
		.getByRole("row")
		.filter({ hasText: "架空商事株式会社" });
	await expect(organizationRow).toContainText("1");
	await assertMobileLayout(page);
	await page
		.getByRole("button", { name: "CSV をアップロード", exact: true })
		.click();
	await page.locator("input[type=file]").setInputFiles({
		name: "organizations.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(
			`組織名,親の組織名\n${organizationName},架空商事株式会社\n存在しない子,存在しない親\n`,
		),
	});
	await expect(page.getByText("CSV のアップロード確認")).toBeVisible();
	await expect(page.getByText("エラーの行")).toBeVisible();
	await page.getByRole("button", { name: "取り込む", exact: true }).click();
	await expect(page.getByText(organizationName, { exact: true })).toBeVisible();
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "ユーザー", exact: true }).click();
	await expect(page).toHaveURL(/\/kakuu\/settings\/users\?q=&organization=$/);
	await expect(
		page.getByRole("heading", { name: "ユーザー", exact: true }),
	).toBeVisible();
	const aoyamaRow = page.getByRole("row").filter({ hasText: "青山花子" });
	await expect(aoyamaRow).toContainText("架空商事株式会社");
	await expect(aoyamaRow).toContainText("Owner");
	await assertMobileLayout(page);
	await aoyamaRow.getByRole("link", { name: "青山花子", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "ユーザー詳細", exact: true }),
	).toBeVisible();
	await expect(
		page.getByRole("cell", { name: "架空商事株式会社", exact: true }),
	).toBeVisible();
	await expect(
		page
			.getByRole("row")
			.filter({ hasText: "Owner" })
			.getByRole("checkbox", { name: "配下を含む" }),
	).toBeChecked();
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "ユーザー", exact: true }).click();
	await expect(page.getByRole("heading", { name: "ユーザー" })).toBeVisible();
	await page.getByRole("button", { name: "招待", exact: true }).click();
	await page.getByLabel("氏名").fill("白石美咲");
	await page.getByLabel("メール").fill(invitedUserEmail);
	await page.getByRole("button", { name: "招待", exact: true }).click();
	await expect(page.getByText("招待リンク")).toBeVisible();
	await page
		.getByRole("button", { name: "CSV をアップロード", exact: true })
		.click();
	await page.locator("input[type=file]").setInputFiles({
		name: "users.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(
			`氏名,メール,所属の組織名,ロール名,見られる組織名\n白石美咲,${invitedUserEmail},${organizationName},Owner,${organizationName}\n`,
		),
	});
	await expect(page.getByText("CSV のアップロード確認")).toBeVisible();
	await page.getByRole("button", { name: "キャンセル", exact: true }).click();
	const invitationPath = await page.getByLabel("招待リンク").inputValue();
	expect(invitationPath).toMatch(/\/invitations\/[^/]+$/);
	await page.getByRole("link", { name: "白石美咲", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "ユーザー詳細", exact: true }),
	).toBeVisible();
	await assertMobileLayout(page);
	await expect(page.getByText("所属組織")).toBeVisible();
	await page.getByRole("button", { name: "ロールを追加", exact: true }).click();
	await page
		.getByLabel("見られる組織")
		.selectOption({ label: organizationName });
	await page.getByLabel("配下を含む").check();
	await saveAndWaitForSuccess(
		page,
		page.getByRole("button", { name: "保存", exact: true }),
		/\/api\/users\/[^/]+\/grants$/,
	);
	await page.reload();
	await expect(
		page.getByRole("cell", { name: organizationName, exact: true }),
	).toBeVisible();
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "ロール", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "ロール", exact: true }),
	).toBeVisible();
	await assertMobileLayout(page);
	await page.getByRole("link", { name: "Owner", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "ロール詳細", exact: true }),
	).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Owner", exact: true }),
	).toBeVisible();
	await expect(page.getByText("青山花子", { exact: true })).toBeVisible();
	for (const label of [
		"会議の記録を見る",
		"議事録を直して確定する",
		"会議の記録を削除する",
		"ファシリテーターを管理する",
		"組織とユーザーを管理する",
		"ロールを管理する",
		"テナントの設定を変える",
	]) {
		const checkbox = page.getByRole("checkbox", { name: label });
		await expect(checkbox).toBeVisible();
		await expect(checkbox).toBeChecked();
		await expect(checkbox).toBeDisabled();
	}
	await expect(page.locator('input[type="checkbox"]')).toHaveCount(7);
	await assertMobileLayout(page);
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "ロール", exact: true }).click();
	await page.getByRole("button", { name: "ロールを追加", exact: true }).click();
	await page.getByLabel("名前").fill(roleName);
	await saveAndWaitForSuccess(
		page,
		page.getByRole("button", { name: "保存", exact: true }),
		/\/api\/roles$/,
	);
	await expect(
		page.getByRole("heading", { name: "ロール詳細", exact: true }),
	).toBeVisible();
	await Promise.all([
		page.waitForResponse(
			(response) =>
				/\/api\/roles\/[^/]+$/.test(new URL(response.url()).pathname) &&
				response.request().method() === "GET",
		),
		page.reload(),
	]);
	for (const label of [
		"会議の記録を見る",
		"議事録を直して確定する",
		"会議の記録を削除する",
		"ファシリテーターを管理する",
		"組織とユーザーを管理する",
		"ロールを管理する",
		"テナントの設定を変える",
	]) {
		await expect(page.getByRole("checkbox", { name: label })).toBeEnabled();
	}
	await page.getByRole("checkbox", { name: "会議の記録を見る" }).click();
	await expect(
		page.getByRole("checkbox", { name: "会議の記録を見る" }),
	).toBeChecked();
	await saveAndWaitForSuccess(
		page,
		page.getByRole("button", { name: "保存", exact: true }),
		/\/api\/roles\/[^/]+$/,
	);
	await expect(page).toHaveURL(/\/kakuu\/settings\/roles$/);
	await expect(
		page.getByRole("heading", { name: "ロール", exact: true }),
	).toBeVisible();
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "ロール", exact: true }).click();
	await page.getByRole("link", { name: roleName, exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "ロール詳細", exact: true }),
	).toBeVisible();
	await expect(
		page.getByRole("checkbox", { name: "会議の記録を見る" }),
	).toBeChecked();
	await assertMobileLayout(page);
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "テナント", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "テナント設定", exact: true }),
	).toBeVisible();
	await page.getByLabel("記録の保存期間").fill("90");
	await saveAndWaitForSuccess(
		page,
		page.getByRole("button", { name: "保存", exact: true }),
		/\/api\/tenant$/,
	);
	await assertMobileLayout(page);
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "テナント一覧", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "テナント一覧", exact: true }),
	).toBeVisible();
	await assertMobileLayout(page);
	await expect(
		page.getByRole("button", { name: "テナントを追加", exact: true }),
	).toBeVisible();
	await page
		.getByRole("button", { name: "テナントを追加", exact: true })
		.click();
	const tenantDialog = page.getByRole("dialog");
	await expect(
		tenantDialog.getByRole("heading", { name: "テナントを作成" }),
	).toBeVisible();
	await tenantDialog.getByLabel("会社名").fill(tenantCompanyName);
	await tenantDialog.getByLabel("英字名").fill(tenantSlug);
	await tenantDialog.getByLabel("Owner の氏名").fill("青山花子");
	await tenantDialog
		.getByLabel("Owner のメール")
		.fill("aoyama.hanako@platform.example");
	await saveAndWaitForSuccess(
		page,
		tenantDialog.getByRole("button", { name: "保存", exact: true }),
		/\/api\/admin\/tenants$/,
	);
	await expect(
		page.getByText(tenantCompanyName, { exact: true }),
	).toBeVisible();
	await page.getByRole("link", { name: tenantSlug, exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "テナント詳細", exact: true }),
	).toBeVisible();
	await expect(page.getByLabel("会社名")).toHaveValue(tenantCompanyName);
	await assertMobileLayout(page);
	await page.getByRole("button", { name: "ユーザー", exact: true }).click();
	await page.getByRole("menuitem", { name: "自分のアカウント" }).click();
	await expect(page).toHaveURL(/\/account$/);
	await expect(page.getByRole("main")).not.toContainText("ロール");
	await expect(page.getByRole("main")).not.toContainText("権限");
	await expect(
		page.getByRole("heading", { name: "自分のアカウント", exact: true }),
	).toBeVisible();
	await assertMobileLayout(page);
	const logoutContext = await browser.newContext();
	const logoutPage = await logoutContext.newPage();
	await logoutPage.goto("/login");
	await logoutPage
		.getByLabel("メール")
		.fill(process.env.E2E_SUPERADMIN_EMAIL as string);
	await logoutPage
		.getByLabel("パスワード")
		.fill(process.env.E2E_SUPERADMIN_PASSWORD as string);
	await logoutPage
		.getByRole("button", { name: "ログイン", exact: true })
		.click();
	await expect(logoutPage).not.toHaveURL(/\/login$/);
	await logoutPage
		.getByRole("button", { name: "ユーザー", exact: true })
		.click();
	await logoutPage.getByRole("menuitem", { name: "ログアウト" }).click();
	await expect(logoutPage).toHaveURL(/\/login$/);
	await logoutContext.close();
});

test("accepts an invitation link once", async ({ page, browser }) => {
	const runId = Date.now().toString(36);
	const invitedUserEmail = `shiraishi.misaki+e2e${runId}@kakuu.example`;
	const invitationPassword = "InvitationPassword-2026";

	await login(page);
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "ユーザー", exact: true }).click();
	await page.getByRole("button", { name: "招待", exact: true }).click();
	await page.getByLabel("氏名").fill("白石美咲");
	await page.getByLabel("メール").fill(invitedUserEmail);
	await page.getByRole("button", { name: "招待", exact: true }).click();
	const invitationPath = await page.getByLabel("招待リンク").inputValue();
	const invitationPage = await browser.newPage({
		viewport: { width: 390, height: 844 },
	});
	await invitationPage.goto(invitationPath);
	await expect(invitationPage.getByText("白石美咲")).toBeVisible();
	await invitationPage.getByLabel("パスワード").fill(invitationPassword);
	await saveAndWaitForSuccess(
		invitationPage,
		invitationPage.getByRole("button", { name: "保存", exact: true }),
		/\/api\/invitations\/accept$/,
	);
	await expect(invitationPage).toHaveURL(/\/login$/);
	await invitationPage.getByLabel("メール").fill(invitedUserEmail);
	await invitationPage.getByLabel("パスワード").fill(invitationPassword);
	await invitationPage
		.getByRole("button", { name: "ログイン", exact: true })
		.click();
	await expect(invitationPage).not.toHaveURL(/\/login$/);
	await expect(
		invitationPage.getByRole("banner").locator(".account-menu > span"),
	).toBeHidden();
});

test("SuperAdmin views tenant management with tenant creation controls", async ({
	page,
}) => {
	await login(page);
	await openMobileNavigation(page);
	await page.getByRole("link", { name: "テナント一覧", exact: true }).click();
	await expect(page).toHaveURL(/\/admin\/tenants$/);
	await expect(
		page.getByRole("button", { name: "テナントを追加", exact: true }),
	).toBeVisible();
	await expect(
		page.getByRole("link", { name: "kakuu", exact: true }),
	).toBeVisible();
});

async function openSidebarLink(
	page: import("@playwright/test").Page,
	label: string,
) {
	await expect(page.locator(".header-bar")).toBeVisible();
	if (await page.getByRole("button", { name: "メニュー" }).isVisible()) {
		await page.getByRole("button", { name: "メニュー" }).click();
		await expect(
			page.getByRole("navigation", { name: "サイドバー" }),
		).toBeVisible();
	}
	await expect(
		page.getByRole("link", { name: label, exact: true }),
	).toBeVisible();
	await page.getByRole("link", { name: label, exact: true }).click();
}

async function assertSharedFieldLook(
	fields: import("@playwright/test").Locator,
) {
	await expect(fields.first()).toBeVisible();
	const looks = await fields.evaluateAll((elements) => {
		const reference = document.createElement("input");
		reference.className = "ui-input";
		document.body.append(reference);
		const look = (element: Element) => {
			const style = getComputedStyle(element);
			return {
				fontFamily: style.fontFamily,
				fontWeight: style.fontWeight,
				borderStyle: style.borderTopStyle,
				borderWidth: style.borderTopWidth,
				borderColor: style.borderTopColor,
				borderRadius: style.borderTopLeftRadius,
				padding: style.padding,
			};
		};
		const expected = look(reference);
		reference.remove();
		return elements.map((element) => ({ actual: look(element), expected }));
	});
	for (const { actual, expected } of looks)
		expect.soft(actual).toEqual(expected);
}

async function assertLineTextsFullyVisible(
	page: import("@playwright/test").Page,
) {
	const lineFields = page
		.getByRole("main")
		.locator('textarea, input:not([aria-label="読みの指定"])');
	const firstLine = lineFields.first();
	const originalText = await firstLine.inputValue();
	const longText = "本日の進め方と目的を順番に確認させてください。".repeat(12);
	const save = page.getByRole("button", { name: "保存", exact: true });
	await firstLine.fill(longText);
	await saveAndWaitForSuccess(page, save, /\/api\/facilitators\/[^/]+$/);
	const assertNoClippedLineFields = async (width: number) => {
		await expect(firstLine).toHaveValue(longText);
		const clipped = await lineFields.evaluateAll((elements) =>
			elements
				.map((element) => {
					const box = element.getBoundingClientRect();
					return {
						text: (element as HTMLTextAreaElement).value,
						hiddenWidth: element.scrollWidth - element.clientWidth,
						hiddenHeight: element.scrollHeight - element.clientHeight,
						outsideViewport: box.left < 0 || box.right > window.innerWidth,
					};
				})
				.filter(
					(field) =>
						field.hiddenWidth > 0 ||
						field.hiddenHeight > 0 ||
						field.outsideViewport,
				),
		);
		expect.soft(clipped, `clipped line fields at ${width}px`).toEqual([]);
	};
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.getByRole("tab", { name: "進行" }).click();
	await page.getByRole("tab", { name: "話す文" }).click();
	await assertNoClippedLineFields(1440);
	await page.setViewportSize({ width: 390, height: 900 });
	await assertNoClippedLineFields(390);
	await firstLine.fill(originalText);
	await saveAndWaitForSuccess(page, save, /\/api\/facilitators\/[^/]+$/);
}

async function openFacilitatorDetail(page: import("@playwright/test").Page) {
	await openSidebarLink(page, "ファシリテーター");
	await expect(
		page.getByRole("heading", { name: "ファシリテーター" }),
	).toBeVisible();
	await page.getByRole("main").getByRole("link").first().click();
	await expect(
		page.getByRole("heading", { name: "ファシリテーションボット" }),
	).toBeVisible();
}

async function assertContrast(locator: import("@playwright/test").Locator) {
	const ratios = await locator.evaluateAll((elements) => {
		const parse = (value: string) => {
			const match = value.match(/rgba?\(([^)]+)\)/);
			if (!match) return null;
			const channels = match[1].split(",").map(Number);
			return channels.length >= 3
				? [channels[0], channels[1], channels[2], channels[3] ?? 1]
				: null;
		};
		const luminance = (color: number[]) => {
			const channels = color.slice(0, 3).map((channel) => {
				const normalized = channel / 255;
				return normalized <= 0.03928
					? normalized / 12.92
					: ((normalized + 0.055) / 1.055) ** 2.4;
			});
			return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
		};
		return elements.map((element) => {
			const style = getComputedStyle(element);
			const foreground = parse(style.color) ?? [0, 0, 0, 1];
			let background: Element | null = element;
			let backgroundColor: number[] | null = null;
			while (background && !backgroundColor) {
				const candidate = parse(getComputedStyle(background).backgroundColor);
				if (candidate && candidate[3] > 0) backgroundColor = candidate;
				background = background.parentElement;
			}
			const back = backgroundColor ?? [255, 255, 255, 1];
			const foregroundLuminance = luminance(foreground);
			const backgroundLuminance = luminance(back);
			return (
				(Math.max(foregroundLuminance, backgroundLuminance) + 0.05) /
				(Math.min(foregroundLuminance, backgroundLuminance) + 0.05)
			);
		});
	});
	for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5);
}

async function assertInsideViewport(
	page: import("@playwright/test").Page,
	locator: import("@playwright/test").Locator,
) {
	const viewport = page.viewportSize();
	const boxes = await locator.evaluateAll((elements) =>
		elements.map((element) => {
			const box = element.getBoundingClientRect();
			return {
				left: box.left,
				right: box.right,
				top: box.top,
				bottom: box.bottom,
			};
		}),
	);
	for (const box of boxes) {
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.right).toBeLessThanOrEqual(viewport?.width ?? 0);
		expect(box.top).toBeGreaterThanOrEqual(0);
		expect(box.bottom).toBeLessThanOrEqual(viewport?.height ?? 0);
	}
}

async function assertNoHorizontalOverflow(
	page: import("@playwright/test").Page,
) {
	await expect(
		page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
	).resolves.toBe(true);
}

async function assertFoundationLayout(
	page: import("@playwright/test").Page,
	navigateTo: (label: string) => Promise<void>,
) {
	await expect(page).toHaveURL(/\/kakuu\/meetings/);
	await assertHeaderForViewport(page);
	await assertNoHorizontalOverflow(page);
	await navigateTo("ファシリテーター");
	await expect(
		page.getByRole("heading", { name: "ファシリテーター", exact: true }),
	).toBeVisible();
	await expect(page.getByRole("main").getByRole("link").first()).toHaveText(
		"ファシリテーションボット",
	);
	await assertNoHorizontalOverflow(page);
	await page.getByRole("main").getByRole("link").first().click();
	for (const label of ["基本", "話す文", "進行", "入る会議"])
		await expect(page.getByRole("tab", { name: label })).toBeVisible();
	await navigateTo("会議");
	await expect(
		page.getByRole("heading", { name: "会議", exact: true }),
	).toBeVisible();
	await assertNoHorizontalOverflow(page);
}

async function assertMobileNavigationLayout(
	page: import("@playwright/test").Page,
) {
	const menu = page.getByRole("button", { name: "メニュー" });
	await expect(menu).toHaveAttribute("aria-expanded", "false");
	await expect(
		page.getByRole("navigation", { name: "サイドバー" }),
	).toBeHidden();
	await menu.click();
	await expect(menu).toHaveAttribute("aria-expanded", "true");
	await expect(
		page.getByRole("navigation", { name: "サイドバー" }),
	).toBeVisible();
	await menu.click();
	await expect(
		page.getByRole("navigation", { name: "サイドバー" }),
	).toBeHidden();
}

test("shows the login screen", async ({ browser }) => {
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto("/login");
	await expect(page).toHaveURL(/\/login$/);
	await expect(
		page.getByRole("heading", { name: "ログイン", exact: true }),
	).toBeVisible();
	await context.close();
});

test("renders a phone at its device width", async ({ browser }) => {
	const context = await browser.newContext({
		viewport: { width: 390, height: 844 },
	});
	const page = await context.newPage();
	await page.goto("/login");
	await expect(
		page.getByRole("heading", { name: "ログイン", exact: true }),
	).toBeVisible();
	expect(await page.evaluate(() => document.doctype?.name)).toBe("html");
	expect(await page.locator('meta[charset="UTF-8" i]').count()).toBe(1);
	expect(
		await page.locator('meta[name="viewport"]').getAttribute("content"),
	).toContain("width=device-width");
	await context.close();
});

test("matches foundation layout at 390px", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 900 });
	await login(page);
	await assertMobileNavigationLayout(page);
	await assertFoundationLayout(page, async (label) => {
		await openMobileNavigation(page);
		await page
			.getByRole("navigation", { name: "サイドバー" })
			.getByRole("link", { name: label, exact: true })
			.click();
	});
});

test("matches foundation layout at 1280px", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await login(page);
	await assertFoundationLayout(page, async (label) => {
		await page.getByRole("link", { name: label, exact: true }).click();
	});
});

test("keeps facilitator tabs readable", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await login(page);
	await openFacilitatorDetail(page);
	await assertContrast(page.getByRole("tab"));
});

test("keeps CSV confirmation actions and result column visible", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 900 });
	await login(page);
	await openSidebarLink(page, "ユーザー");
	await page.locator("#user-csv").setInputFiles({
		name: "users.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(
			"名前,メール,組織\n青山花子,aoyama@kakuu.example,架空商事株式会社\n白石美咲,shiraishi@kakuu.example,架空商事株式会社",
		),
	});
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await expect(
		dialog.getByRole("button", { name: "キャンセル" }),
	).toBeVisible();
	await expect(dialog.getByRole("button", { name: "取り込む" })).toBeVisible();
	await expect(
		dialog.getByRole("columnheader", { name: "結果" }),
	).toBeVisible();
	await assertContrast(dialog.getByRole("button").filter({ hasText: /\S/ }));
	await assertInsideViewport(page, dialog.getByRole("button"));
	await assertInsideViewport(
		page,
		dialog.getByRole("columnheader", { name: "結果" }),
	);
});

test("shows Japanese meeting join choices", async ({ page }) => {
	for (const width of [390, 1440]) {
		await page.setViewportSize({ width, height: 900 });
		await login(page);
		await openFacilitatorDetail(page);
		await page.getByRole("tab", { name: "入る会議" }).click();
		for (const text of [
			"入る会議の条件",
			"このアドレスがカレンダーの招待に入っている会議",
			"入る時刻",
			"開始時刻ちょうど。主催者が入るまで待つ",
			"同意の基準",
			"社外の参加者のうち1人が許可し、誰も断らない",
		])
			await expect(
				page.getByRole("main").getByText(text, { exact: true }),
			).toBeVisible();
		for (const [headingText, sentenceText] of [
			["入る会議の条件", "このアドレスがカレンダーの招待に入っている会議"],
			["入る時刻", "開始時刻ちょうど。主催者が入るまで待つ"],
			["同意の基準", "社外の参加者のうち1人が許可し、誰も断らない"],
		]) {
			const headingBox = await page
				.getByRole("main")
				.getByText(headingText, { exact: true })
				.boundingBox();
			const sentenceBox = await page
				.getByRole("main")
				.getByText(sentenceText, { exact: true })
				.boundingBox();
			expect(headingBox).not.toBeNull();
			expect(sentenceBox).not.toBeNull();
			const headingBounds = headingBox as NonNullable<typeof headingBox>;
			const sentenceBounds = sentenceBox as NonNullable<typeof sentenceBox>;
			expect(sentenceBounds.y).toBeGreaterThanOrEqual(
				headingBounds.y + headingBounds.height,
			);
		}
		await expect(
			page.getByRole("main").locator("input, textarea, select"),
		).toHaveCount(0);
		await expect(
			page.getByRole("button", { name: "保存", exact: true }),
		).toHaveCount(0);
	}
});

test("keeps voice preview failure inside the viewport", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await login(page);
	await openFacilitatorDetail(page);
	await page.getByRole("tab", { name: "話す文" }).click();
	await page.route("**/voice-preview", (route) =>
		route.fulfill({
			status: 502,
			contentType: "application/json",
			body: '{"code":"generationFailed"}',
		}),
	);
	await page.getByRole("button", { name: /試聴/ }).first().click();
	const alert = page.getByRole("alert");
	await expect(alert).toBeVisible();
	await assertInsideViewport(page, alert);
});

test("keeps mobile header and drawer from overlapping page content", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 900 });
	await login(page);
	await expect(page.locator(".header-bar")).toBeVisible();
	const headerItems = page.locator(
		".header-bar > .mobile-navigation-trigger, .header-bar > strong, .header-bar > .account-menu",
	);
	const before = await headerItems.evaluateAll((elements) =>
		elements.map((element) => {
			const box = element.getBoundingClientRect();
			return {
				left: box.left,
				right: box.right,
				top: box.top,
				bottom: box.bottom,
			};
		}),
	);
	for (let index = 1; index < before.length; index += 1) {
		expect(before[index - 1].right).toBeLessThanOrEqual(before[index].left);
	}
	const content = page.locator(".page-content");
	const contentTop = (await content.boundingBox())?.y;
	await page.getByRole("button", { name: "メニュー" }).click();
	const drawer = page.getByRole("navigation", { name: "サイドバー" });
	await expect(drawer).toBeVisible();
	await expect(page.locator(".page-content")).toHaveCSS("position", "relative");
	expect((await content.boundingBox())?.y).toBe(contentTop);
});

test("shows the facilitation defaults and spoken-line reading", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await login(page);
	const statusFilter = page.getByRole("combobox", { name: "すべての状態" });
	await expect(statusFilter).toBeVisible();
	await assertSharedFieldLook(page.getByRole("main").locator("select"));
	await openFacilitatorDetail(page);
	await page.getByRole("tab", { name: "進行" }).click();
	await expect(page.getByLabel("最初の挨拶と進め方の確認")).toHaveValue(
		"挨拶と目的の確認",
	);
	await expect(page.getByLabel("議題の区切りと渡し方")).toHaveValue(
		"相手の課題を伺う",
	);
	await expect(page.getByLabel("タイムキーピング")).toHaveValue(
		"終了の10分前に残り時間を伝え、5分前にまとめに入る",
	);
	await expect(page.getByLabel("締め")).toHaveValue("提案と次の一歩の確認");
	await expect(page.getByText("自由な指示")).toBeVisible();
	await assertSharedFieldLook(page.getByRole("main").getByRole("textbox"));
	await page.getByRole("tab", { name: "話す文" }).click();
	await expect
		.soft(page.getByRole("textbox", { name: "読みの指定" }).first())
		.toHaveValue("");
	await assertLineTextsFullyVisible(page);
});

test("keeps meeting and facilitator links visible at tablet widths", async ({
	page,
}) => {
	await page.setViewportSize({ width: 900, height: 900 });
	await login(page);
	await openSidebarLink(page, "ファシリテーター");
	await expect(
		page
			.getByRole("main")
			.getByRole("link", { name: "ファシリテーションボット" }),
	).toBeVisible();
	const invitation = await page.request.put(
		`/api/bot/invitations/tablet-${Date.now()}`,
		{
			headers: { authorization: "Bearer test-bot-token" },
			data: {
				tenantSlug: "kakuu",
				title: "タブレット幅の会議",
				startsAt: "2027-01-03T10:00:00Z",
				endsAt: "2027-01-03T11:00:00Z",
				meetUrl: "https://meet.google.com/tablet-check",
				organizerEmail: "aoyama.hanako@platform.example",
				attendees: [
					{ email: "shiraishi.misaki@kakuu.example", displayName: "白石美咲" },
				],
				cancelled: false,
			},
		},
	);
	expect(invitation.status()).toBe(200);
	await openSidebarLink(page, "会議");
	await expect(
		page.getByRole("main").getByRole("link", { name: "タブレット幅の会議" }),
	).toBeVisible();
});

test("uses the phone viewport for a mobile meeting list", async ({
	browser,
}) => {
	const context = await browser.newContext({
		storageState: join(process.cwd(), "e2e", "auth-state.json"),
		isMobile: true,
		viewport: { width: 390, height: 844 },
	});
	const page = await context.newPage();
	await page.goto("/kakuu/meetings?q=&status=&organization=");
	await expect(page.evaluate(() => window.innerWidth)).resolves.toBe(390);
	await expect(
		page.getByRole("heading", { name: "会議", exact: true }),
	).toBeVisible();
	await context.close();
});

test("does not render duplicate mobile labels in foundation lists", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 900 });
	await login(page);
	const cases = [
		["ユーザー", "氏名", "青山花子"],
		["ロール", "ロール", "Owner"],
		["テナント一覧", "会社名", "架空商事株式会社"],
		["組織", "組織", "架空商事株式会社"],
	] as const;
	for (const [navigationLabel, label, rowText] of cases) {
		await openSidebarLink(page, navigationLabel);
		const row = page.getByRole("row").filter({ hasText: rowText }).first();
		const cell = row.locator(`td[data-label="${label}"]`);
		await expect(cell).toBeVisible();
		const duplicateLabelCount = await cell.evaluate((element) => {
			const pseudoLabel = getComputedStyle(element, "::before").content;
			const explicitLabel = element.querySelector(".mobile-cell-label");
			return (
				Number(pseudoLabel !== "none" && pseudoLabel !== "normal") +
				Number(Boolean(explicitLabel))
			);
		});
		expect(duplicateLabelCount).toBe(0);
	}
});

test("keeps CSV confirmation columns separated", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 900 });
	await login(page);
	await openSidebarLink(page, "組織");
	await page
		.getByRole("button", { name: "CSV をアップロード", exact: true })
		.click();
	await page.locator('input[type="file"]').setInputFiles({
		name: "organizations.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(
			"組織名,親の組織名\n非常に長い組織名のテスト,架空商事株式会社\n",
		),
	});
	const dialog = page.getByRole("dialog");
	await expect(
		dialog.getByRole("columnheader", { name: "結果" }),
	).toBeVisible();
	const contentBox = await dialog
		.getByRole("columnheader", { name: "内容" })
		.boundingBox();
	const resultBox = await dialog
		.getByRole("columnheader", { name: "結果" })
		.boundingBox();
	expect(contentBox).not.toBeNull();
	expect(resultBox).not.toBeNull();
	const contentBounds = contentBox as NonNullable<typeof contentBox>;
	const resultBounds = resultBox as NonNullable<typeof resultBox>;
	expect(contentBounds.x + contentBounds.width).toBeLessThanOrEqual(
		resultBounds.x,
	);
});

test("keeps the voice preview failure on one readable line", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await login(page);
	await openFacilitatorDetail(page);
	await page.getByRole("tab", { name: "話す文" }).click();
	await page.route("**/voice-preview", (route) =>
		route.fulfill({ status: 502, contentType: "application/json", body: "{}" }),
	);
	await page.getByRole("button", { name: /試聴/ }).first().click();
	const alert = page.getByRole("alert");
	await expect(alert).toBeVisible();
	const lineCount = await alert.evaluate((element) => {
		const range = document.createRange();
		range.selectNodeContents(element);
		return range.getClientRects().length;
	});
	expect(lineCount).toBe(1);
});

test("uses only the sales facilitator as the invitation default", async ({
	page,
}) => {
	await page.setViewportSize({ width: 900, height: 900 });
	await login(page);
	const invitation = await page.request.put(
		`/api/bot/invitations/default-${Date.now()}`,
		{
			headers: { authorization: "Bearer test-bot-token" },
			data: {
				tenantSlug: "kakuu",
				title: "既定ファシリテーター確認",
				startsAt: "2027-01-02T10:00:00Z",
				endsAt: "2027-01-02T11:00:00Z",
				meetUrl: "https://meet.google.com/default-check",
				organizerEmail: "aoyama.hanako@platform.example",
				attendees: [
					{ email: "shiraishi.misaki@kakuu.example", displayName: "白石美咲" },
					{
						email: "meeting@kakuu.example",
						displayName: "ファシリテーションボット",
					},
				],
				cancelled: false,
			},
		},
	);
	expect(invitation.status()).toBe(200);
	await page.goto("/kakuu/meetings?q=&status=&organization=");
	const card = page
		.getByRole("article")
		.filter({ hasText: "既定ファシリテーター確認" });
	await expect(card).toBeVisible();
	await expect(
		card.getByRole("combobox", { name: "ファシリテーター" }),
	).toHaveValue("facilitator");
});

test("keeps tenant owners and a single company heading", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 900 });
	await login(page);
	await page.goto("/admin/tenants/kakuu");
	await expect(
		page.getByRole("heading", { name: "テナント詳細", exact: true }),
	).toBeVisible();
	await expect(
		page.getByRole("main").getByText("架空商事株式会社", { exact: true }),
	).toHaveCount(0);
	await expect(
		page
			.getByRole("main")
			.getByRole("combobox", { name: "Owner" })
			.locator("option:checked"),
	).toHaveText("青山花子 (aoyama.hanako@platform.example)");
});

test("keeps mobile join text and header inside the viewport", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 900 });
	await login(page);
	await openFacilitatorDetail(page);
	await page.getByRole("tab", { name: "入る会議" }).click();
	await expect(page.getByRole("tab", { name: "入る会議" })).toBeVisible();
	const headerItems = page.locator(
		".header-bar > .mobile-navigation-trigger, .header-bar > strong, .header-bar > .account-menu",
	);
	await expect(headerItems).toHaveCount(3);
	const boxes = await headerItems.evaluateAll((elements) =>
		elements.map((element) => {
			const box = element.getBoundingClientRect();
			return {
				left: box.left,
				right: box.right,
				clientWidth: element.clientWidth,
				scrollWidth: element.scrollWidth,
			};
		}),
	);
	for (const box of boxes) {
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.right).toBeLessThanOrEqual(390);
		expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
	}
});

test("removes extra frames and repeated account summary values", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 900 });
	await login(page);
	await openSidebarLink(page, "ユーザー");
	await page.getByRole("link", { name: "青山花子", exact: true }).click();
	await expect(page.getByRole("main").locator(":scope > .ui-card")).toHaveCount(
		0,
	);
	await expect(
		page.getByRole("row").nth(1).getByRole("cell").first(),
	).toHaveText("SuperAdmin");
	await expect(
		page.getByRole("row").nth(2).getByRole("cell").first(),
	).toHaveText("Owner");
	await page.getByRole("button", { name: "ユーザー", exact: true }).click();
	await page.getByRole("menuitem", { name: "自分のアカウント" }).click();
	await expect(page.getByRole("main").locator(":scope > .ui-card")).toHaveCount(
		0,
	);
	await expect(
		page
			.getByRole("main")
			.getByRole("heading", { name: "青山花子", exact: true }),
	).toHaveCount(0);
	await expect(
		page
			.getByRole("main")
			.getByText("aoyama.hanako@platform.example", { exact: true }),
	).toHaveCount(0);
});

test("keeps navigation responsive from 320px through the 1101px breakpoint", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 900 });
	await login(page);
	const menu = page.getByRole("button", { name: "メニュー" });
	const sidebar = page.getByRole("navigation", { name: "サイドバー" });
	await expect(menu).toBeVisible();
	await expect(sidebar).toBeHidden();
	await menu.click();
	await expect(sidebar).toBeVisible();
	await sidebar.getByRole("link", { name: "会議", exact: true }).click();
	await expect(sidebar).toBeHidden();

	await page.setViewportSize({ width: 1000, height: 900 });
	await expect(menu).toBeVisible();
	await expect(sidebar).toBeHidden();
	await menu.click();
	await expect(sidebar).toBeVisible();
	await sidebar
		.getByRole("link", { name: "ファシリテーター", exact: true })
		.click();
	await expect(sidebar).toBeHidden();

	await page.setViewportSize({ width: 1101, height: 900 });
	await expect(menu).toBeHidden();
	await expect(sidebar).toBeVisible();

	await page.setViewportSize({ width: 1100, height: 900 });
	await expect(menu).toBeVisible();
	await expect(sidebar).toBeHidden();
});

test("keeps long CSV confirmation cell text inside its columns at 375px and 1280px", async ({
	page,
}) => {
	const longName = "非常に長い参加者名を確認するためのテストデータ";
	const longEmail =
		"participant-with-a-very-long-email-address-for-csv-layout@example.com";
	const longOrganization = "非常に長い組織名を確認するためのテストデータ";
	const csv = Buffer.from(
		`名前,メール,組織\n${longName},${longEmail},架空商事株式会社\n${longName},${longEmail},${longOrganization}`,
	);

	for (const width of [375, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		await login(page);
		await openSidebarLink(page, "ユーザー");
		await page.locator("#user-csv").setInputFiles({
			name: "users.csv",
			mimeType: "text/csv",
			buffer: csv,
		});
		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();
		const cells = dialog.locator("tbody td");
		await expect(cells).toHaveCount(9);
		const contentCells = dialog.locator("tbody tr td:nth-child(2)");
		await expect(contentCells.nth(0)).toContainText(longName);
		await expect(contentCells.nth(0)).toContainText(longEmail);
		await expect(contentCells.nth(0)).toContainText("架空商事株式会社");
		await expect(contentCells.nth(1)).toContainText(longName);
		await expect(contentCells.nth(1)).toContainText(longEmail);
		await expect(contentCells.nth(1)).toContainText(longOrganization);
		await expect(contentCells.nth(2)).toContainText(
			`3 ${longName}, ${longEmail}, ${longOrganization} 組織が存在しません`,
		);
		await expect(
			cells.evaluateAll((elements) =>
				elements.every((element) => {
					const cellRect = element.getBoundingClientRect();
					const range = document.createRange();
					range.selectNodeContents(element);
					return Array.from(range.getClientRects()).every(
						(textRect) =>
							textRect.left >= cellRect.left - 1 &&
							textRect.right <= cellRect.right + 1 &&
							textRect.top >= cellRect.top - 1 &&
							textRect.bottom <= cellRect.bottom + 1,
					);
				}),
			),
		).resolves.toBe(true);
		await expect(
			dialog.evaluate((element) => {
				const dialogRect = element.getBoundingClientRect();
				const table = element.querySelector("table");
				if (!table) return false;
				const tableRect = table.getBoundingClientRect();
				return (
					tableRect.left >= dialogRect.left - 1 &&
					tableRect.right <= dialogRect.right + 1 &&
					tableRect.top >= dialogRect.top - 1 &&
					tableRect.bottom <= dialogRect.bottom + 1
				);
			}),
		).resolves.toBe(true);
	}
});
