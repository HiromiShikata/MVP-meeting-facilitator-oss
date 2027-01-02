import { expect, test, type APIRequestContext } from "@playwright/test";
import {
	CAP_REASON_TEXT,
	DESKTOP_VIEWPORT,
	MOBILE_VIEWPORT,
	TENANT_SLUG,
	assertCapReasonFits,
	assertNoHorizontalOverflow,
	createBotMeeting,
	daysFromNow,
	hashPassword,
	minutesFromNow,
	openMeetingFromList,
	readMeetingState,
	waitForMeetingDetail,
	runMinuteJob,
	runSql,
	saveScreenshot,
	uniqueSuffix,
} from "./fixtures/capReason";

const persistDir = process.env.E2E_PAID_PERSIST_DIR as string;
const baseURL = process.env.E2E_PAID_BASE_URL as string;
const includedMeetingMinutesReachedReason = "includedMeetingMinutesReached";

async function capTenantUsage(usageMeetingId: string): Promise<string> {
	const periodStartIso = daysFromNow(-30).toISOString();
	const periodEndIso = daysFromNow(30).toISOString();
	await runSql(
		persistDir,
		`INSERT OR REPLACE INTO tenant_contracts (tenant_id, plan_id, status, current_period_start_iso, current_period_end_iso) SELECT id, 'standard', 'active', '${periodStartIso}', '${periodEndIso}' FROM tenants WHERE slug = '${TENANT_SLUG}'; DELETE FROM tenant_usages WHERE meeting_id = '${usageMeetingId}'; INSERT INTO tenant_usages (tenant_id, period_start_iso, meeting_id, used_minutes) SELECT id, '${periodStartIso}', '${usageMeetingId}', 600 FROM tenants WHERE slug = '${TENANT_SLUG}';`,
	);
	return periodStartIso;
}

async function createCappedMeeting(
	request: APIRequestContext,
	title: string,
): Promise<string> {
	const meetingId = await createBotMeeting(request, {
		title,
		startsAt: minutesFromNow(-10),
		endsAt: minutesFromNow(50),
	});
	await runMinuteJob(baseURL, minutesFromNow(0));
	return meetingId;
}

test.describe("admin with contract permission", () => {
	test("a meeting the usage cap kept from the bot shows the reason, and keeps it after a renewal", async ({
		page,
		request,
	}) => {
		const suffix = uniqueSuffix();
		const title = `上限の会議 E2E admin ${suffix}`;
		await capTenantUsage(`e2e-cap-usage-admin-${suffix}`);
		const meetingId = await createCappedMeeting(request, title);

		const afterFirstRun = await readMeetingState(persistDir, meetingId);
		expect(afterFirstRun).toEqual([
			{
				status: "failed",
				bot_failure_reason: includedMeetingMinutesReachedReason,
			},
		]);

		await page.setViewportSize(MOBILE_VIEWPORT);
		await openMeetingFromList(page, title);
		await assertCapReasonFits(page);
		await assertNoHorizontalOverflow(page);
		await saveScreenshot(page, "admin-cap-mobile");

		await page.setViewportSize(DESKTOP_VIEWPORT);
		await page.reload();
		await waitForMeetingDetail(page, title);
		await assertCapReasonFits(page);
		await assertNoHorizontalOverflow(page);
		await saveScreenshot(page, "admin-cap-desktop");

		await runMinuteJob(baseURL, minutesFromNow(1));
		const afterSecondRun = await readMeetingState(persistDir, meetingId);
		expect(afterSecondRun).toEqual(afterFirstRun);
		await page.reload();
		await waitForMeetingDetail(page, title);
		await assertCapReasonFits(page);

		const renewedPeriodStartIso = daysFromNow(0).toISOString();
		await runSql(
			persistDir,
			`UPDATE tenant_contracts SET current_period_start_iso = '${renewedPeriodStartIso}', current_period_end_iso = '${daysFromNow(30).toISOString()}' WHERE tenant_id = (SELECT id FROM tenants WHERE slug = '${TENANT_SLUG}')`,
		);
		await page.reload();
		await waitForMeetingDetail(page, title);
		await assertCapReasonFits(page);
		await assertNoHorizontalOverflow(page);
		await saveScreenshot(page, "admin-renewed-desktop");
		await expect(readMeetingState(persistDir, meetingId)).resolves.toEqual(
			afterFirstRun,
		);
	});
});

test.describe("member without contract permission", () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test("a member who cannot open the contract screen sees the same reason", async ({
		page,
		request,
	}) => {
		const suffix = uniqueSuffix();
		const title = `上限の会議 E2E member ${suffix}`;
		const memberEmail = "e2e-member@kakuu.example";
		const memberPassword = `e2e-member-${suffix}`;
		const memberRoleId = "e2e-member-role";
		const memberUserId = "e2e-member-user";
		await capTenantUsage(`e2e-cap-usage-member-${suffix}`);
		await runSql(
			persistDir,
			`DELETE FROM user_role_grants WHERE user_id = '${memberUserId}'; DELETE FROM users WHERE id = '${memberUserId}'; DELETE FROM roles WHERE id = '${memberRoleId}'; INSERT INTO roles (id, tenant_id, name, fixed, permissions_json) SELECT '${memberRoleId}', id, 'Viewer', NULL, '["viewMeetingRecords"]' FROM tenants WHERE slug = '${TENANT_SLUG}'; INSERT INTO users (id, tenant_id, name, email, password_hash, status, organization_id, created_at) SELECT '${memberUserId}', id, 'E2E Member', '${memberEmail}', '${hashPassword(memberPassword)}', 'active', 'root', '${new Date().toISOString()}' FROM tenants WHERE slug = '${TENANT_SLUG}'; INSERT INTO user_role_grants (user_id, tenant_id, role_id, viewable_organization_ids_json, include_children) SELECT '${memberUserId}', id, '${memberRoleId}', '["root"]', 1 FROM tenants WHERE slug = '${TENANT_SLUG}';`,
		);
		const meetingId = await createCappedMeeting(request, title);
		await expect(readMeetingState(persistDir, meetingId)).resolves.toEqual([
			{
				status: "failed",
				bot_failure_reason: includedMeetingMinutesReachedReason,
			},
		]);

		await page.goto("/login");
		await page.getByLabel("メール").fill(memberEmail);
		await page.getByLabel("パスワード").fill(memberPassword);
		await page.getByRole("button", { name: "ログイン", exact: true }).click();
		await page.waitForURL((url) => !url.pathname.endsWith("/login"));

		await page.setViewportSize(MOBILE_VIEWPORT);
		await openMeetingFromList(page, title);
		await assertCapReasonFits(page);
		await assertNoHorizontalOverflow(page);
		await saveScreenshot(page, "member-cap-mobile");

		await page.setViewportSize(DESKTOP_VIEWPORT);
		await page.reload();
		await waitForMeetingDetail(page, title);
		await assertCapReasonFits(page);
		await assertNoHorizontalOverflow(page);
		await saveScreenshot(page, "member-cap-desktop");
	});
});

test.describe("admin, meeting failed for another reason", () => {
	test("a failed meeting without a cap reason does not show the cap sentence", async ({
		page,
		request,
	}) => {
		const suffix = uniqueSuffix();
		const title = `他の理由の失敗 E2E ${suffix}`;
		const meetingId = await createBotMeeting(request, {
			title,
			startsAt: minutesFromNow(-10),
			endsAt: minutesFromNow(50),
		});
		await runSql(
			persistDir,
			`UPDATE meetings SET status = 'failed', bot_failure_reason = NULL WHERE id = '${meetingId}'`,
		);
		await expect(readMeetingState(persistDir, meetingId)).resolves.toEqual([
			{ status: "failed", bot_failure_reason: null },
		]);

		await page.setViewportSize(MOBILE_VIEWPORT);
		await openMeetingFromList(page, title);
		await expect(page.getByText(CAP_REASON_TEXT, { exact: true })).toHaveCount(
			0,
		);
		await assertNoHorizontalOverflow(page);
		await saveScreenshot(page, "other-reason-mobile");

		await page.setViewportSize(DESKTOP_VIEWPORT);
		await page.reload();
		await waitForMeetingDetail(page, title);
		await expect(page.getByText(CAP_REASON_TEXT, { exact: true })).toHaveCount(
			0,
		);
		await saveScreenshot(page, "other-reason-desktop");
	});
});
