import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

const execFileAsync = promisify(execFile);

export const CAP_REASON_TEXT =
	"会議時間の上限に達したため、参加しませんでした。";
export const SCREENSHOT_DIRECTORY = "test-results/cap-reason";
export const TENANT_SLUG = "kakuu";
export const MINUTE_CRON = "* * * * *";
export const BOT_API_TOKEN = "test-bot-token";

const MILLISECONDS_PER_MINUTE = 60 * 1000;
const MILLISECONDS_PER_DAY = 24 * 60 * MILLISECONDS_PER_MINUTE;

export const DESKTOP_VIEWPORT = { width: 1280, height: 844 };
export const MOBILE_VIEWPORT = { width: 390, height: 844 };

export function minutesFromNow(minutes: number): Date {
	return new Date(Date.now() + minutes * MILLISECONDS_PER_MINUTE);
}

export function daysFromNow(days: number): Date {
	return new Date(Date.now() + days * MILLISECONDS_PER_DAY);
}

// Meeting times are written without milliseconds, as the bot API examples are.
export function toWholeSecondIso(time: Date): string {
	return time.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function uniqueSuffix(): string {
	return randomBytes(4).toString("hex");
}

// Runs SQL against the local D1 database that a given e2e server reads.
export async function runSql(
	persistDir: string,
	sql: string,
): Promise<unknown[]> {
	const { stdout } = await execFileAsync(
		"npx",
		[
			"wrangler",
			"d1",
			"execute",
			"facilitator-mvp",
			"--local",
			"--persist-to",
			persistDir,
			"--json",
			"--command",
			sql,
		],
		{ maxBuffer: 16 * 1024 * 1024 },
	);
	const parsed = JSON.parse(stdout) as Array<{ results: unknown[] }>;
	return parsed[0].results;
}

export function hashPassword(password: string): string {
	const salt = randomBytes(16);
	const bits = pbkdf2Sync(password, salt, 100000, 32, "sha256");
	return `pbkdf2_sha256$100000$${salt.toString("base64")}$${bits.toString("base64")}`;
}

// Invites a meeting through the bot API and returns its id.
export async function createBotMeeting(
	request: APIRequestContext,
	input: { title: string; startsAt: Date; endsAt: Date },
): Promise<string> {
	const response = await request.put(
		`/api/bot/invitations/e2e-${uniqueSuffix()}`,
		{
			headers: { authorization: `Bearer ${BOT_API_TOKEN}` },
			data: {
				tenantSlug: TENANT_SLUG,
				title: input.title,
				startsAt: toWholeSecondIso(input.startsAt),
				endsAt: toWholeSecondIso(input.endsAt),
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
	expect(response.status()).toBe(200);
	const body = (await response.json()) as { meetingId: string };
	return body.meetingId;
}

// Runs the every-minute scheduled handler of the local Worker at the given time.
// This is the same handler path that the deployed cron trigger runs.
// The local endpoint is documented at
// https://developers.cloudflare.com/workers/configuration/cron-triggers/
export async function runMinuteJob(baseURL: string, at: Date): Promise<void> {
	const query = new URLSearchParams({
		cron: MINUTE_CRON,
		time: String(at.getTime()),
		format: "json",
	});
	const response = await fetch(
		`${baseURL}/cdn-cgi/local/scheduled?${query.toString()}`,
	);
	expect(response.status).toBeLessThan(500);
}

export async function readMeetingState(
	persistDir: string,
	meetingId: string,
): Promise<{ status: string; bot_failure_reason: string | null }[]> {
	return (await runSql(
		persistDir,
		`SELECT status, bot_failure_reason FROM meetings WHERE id = '${meetingId}'`,
	)) as { status: string; bot_failure_reason: string | null }[];
}

export async function openMeetingFromList(
	page: Page,
	title: string,
): Promise<void> {
	await page.goto(`/${TENANT_SLUG}/meetings?q=&status=&organization=`);
	await page.getByRole("link", { name: title, exact: true }).click();
	await expect(page.getByRole("tab", { name: "議事録" })).toBeVisible();
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
	await expect(
		page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
	).resolves.toBe(true);
}

// The reason must be fully readable: not clipped, and inside the viewport.
export async function assertCapReasonFits(page: Page): Promise<void> {
	const reason = page.getByText(CAP_REASON_TEXT, { exact: true });
	await expect(reason).toBeVisible();
	await expect(
		reason.evaluate(
			(element) =>
				element.scrollWidth <= element.clientWidth &&
				element.getBoundingClientRect().right <= window.innerWidth,
		),
	).resolves.toBe(true);
}

export async function saveScreenshot(page: Page, name: string): Promise<void> {
	mkdirSync(SCREENSHOT_DIRECTORY, { recursive: true });
	await page.screenshot({
		path: `${SCREENSHOT_DIRECTORY}/${name}.png`,
		fullPage: true,
	});
}
