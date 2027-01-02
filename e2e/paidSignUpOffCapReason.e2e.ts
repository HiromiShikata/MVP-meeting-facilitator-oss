import { expect, test } from "@playwright/test";
import { join } from "node:path";
import {
	CAP_REASON_TEXT,
	DESKTOP_VIEWPORT,
	MOBILE_VIEWPORT,
	assertNoHorizontalOverflow,
	createBotMeeting,
	minutesFromNow,
	openMeetingFromList,
	saveScreenshot,
	uniqueSuffix,
} from "./fixtures/capReason";

test.use({ storageState: join(process.cwd(), "e2e", "auth-state.json") });

// With the paid sign-up setting empty, no tenant has a contract, so the cap
// reason never applies and the meeting detail screen must not show it.
test("a tenant without a contract shows no cap reason on its meeting detail", async ({
	page,
	request,
}) => {
	const title = `契約のない会議 E2E ${uniqueSuffix()}`;
	await createBotMeeting(request, {
		title,
		startsAt: minutesFromNow(-10),
		endsAt: minutesFromNow(50),
	});

	await page.setViewportSize(MOBILE_VIEWPORT);
	await openMeetingFromList(page, title);
	await expect(page.getByText(CAP_REASON_TEXT, { exact: true })).toHaveCount(0);
	await assertNoHorizontalOverflow(page);
	await saveScreenshot(page, "no-contract-mobile");

	await page.setViewportSize(DESKTOP_VIEWPORT);
	await page.reload();
	await expect(page.getByText(CAP_REASON_TEXT, { exact: true })).toHaveCount(0);
	await assertNoHorizontalOverflow(page);
	await saveScreenshot(page, "no-contract-desktop");
});
