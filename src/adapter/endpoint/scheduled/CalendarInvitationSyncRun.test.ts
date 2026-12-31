import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { CalendarInvitation } from "../../../domain/entity/CalendarInvitation";
import { CalendarInvitationSyncRun } from "./CalendarInvitationSyncRun";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "../../repository/d1/D1RepositoryDatabase";

class SqliteD1Database implements D1RepositoryDatabase {
	constructor(private readonly database: DatabaseSync) {}
	prepare(query: string): D1RepositoryStatement {
		const statement = this.database.prepare(query);
		let values: unknown[] = [];
		const bound: D1RepositoryStatement = {
			bind: (...parameters: unknown[]) => {
				values = parameters;
				return bound;
			},
			all: async <T = Record<string, unknown>>() => ({
				results: statement.all(...values) as T[],
			}),
			first: async <T = Record<string, unknown>>() =>
				(statement.get(...values) as T | undefined) ?? null,
			run: async () => statement.run(...values),
		};
		return bound;
	}
}

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	database
		.prepare(
			"INSERT INTO tenants (id, slug, company_name, status, created_at, mail_domain, retention_days) VALUES (?, ?, ?, ?, ?, ?, ?)",
		)
		.run(
			"tenant-a",
			"alpha",
			"Alpha",
			"active",
			"2026-12-28T00:00:00Z",
			"example.com",
			90,
		);
	database
		.prepare("INSERT INTO organizations (id, tenant_id, name) VALUES (?, ?, ?)")
		.run("org-a", "tenant-a", "Alpha");
	database
		.prepare(
			"INSERT INTO users (id, tenant_id, name, email, password_hash, status, organization_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
		)
		.run(
			"user-a",
			"tenant-a",
			"Owner",
			"owner@example.com",
			null,
			"active",
			"org-a",
			"2026-12-28T00:00:00Z",
		);
	return { database, db: new SqliteD1Database(database) };
};

const googleResponse = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status });
const event = (id: string, organizerEmail = "owner@example.com") => ({
	id,
	status: "confirmed",
	summary: "Planning",
	start: { dateTime: "2026-12-29T01:00:00Z" },
	end: { dateTime: "2026-12-29T02:00:00Z" },
	hangoutLink: "https://meet.google.com/abc-defg-hij",
	organizer: { email: organizerEmail },
	attendees: [
		{ email: "meeting@kakuu.example", displayName: null },
		{ email: "guest@example.com", displayName: "Guest" },
	],
});
const credentials = {
	GOOGLE_CALENDAR_CLIENT_ID: "test-client-id-never-log",
	GOOGLE_CALENDAR_CLIENT_SECRET: "test-client-secret-never-log",
	GOOGLE_CALENDAR_REFRESH_TOKEN: "test-refresh-token-never-log",
	MEETING_BOT_ADDRESS: "meeting@kakuu.example",
};

describe("CalendarInvitationSyncRun", () => {
	it("imports, warns safely, aggregates failures, and does not advance the token", async () => {
		const { database, db } = createDatabase();
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(
				googleResponse({ access_token: "test-access-token-never-log" }),
			)
			.mockResolvedValueOnce(
				googleResponse({
					items: [
						event("failed"),
						{
							...event("skipped", "external.test"),
							attendees: [
								{ email: "meeting@kakuu.example", displayName: null },
								{ email: "nobody.test", displayName: "Private Name" },
							],
						},
						event("successful"),
					],
					nextSyncToken: "next-token",
				}),
			);
		const received: CalendarInvitation[] = [];
		const receive = vi.fn(async (invitation: CalendarInvitation) => {
			if (invitation.calendarEventId === "failed")
				throw new Error("receiver failure");
			received.push(invitation);
		});
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		try {
			await expect(
				CalendarInvitationSyncRun({
					env: { DB: db, ...credentials },
					invitations: { receive, cancelByCalendarEventId: vi.fn() },
					fetch,
				}),
			).rejects.toBeInstanceOf(AggregateError);
			expect(receive).toHaveBeenCalledTimes(2);
			expect(received[0]?.calendarEventId).toBe("successful");
			expect(warn).toHaveBeenCalledWith(
				JSON.stringify({
					event: "calendarInvitationSkipped",
					calendarEventId: "skipped",
					reason: "tenantNotFound",
				}),
			);
			expect(String(warn.mock.calls[0]?.[0])).not.toContain("Private Name");
			expect(
				database
					.prepare(
						"SELECT sync_token FROM calendar_sync_state WHERE calendar_id = ?",
					)
					.get("meeting@kakuu.example"),
			).toBeUndefined();
			expect(new URL(String(fetch.mock.calls[1]?.[0])).pathname).toContain(
				"meeting%40kakuu.example",
			);
		} finally {
			warn.mockRestore();
			database.close();
		}
	});

	it("discards a stored token after 410 and follows with a full read", async () => {
		const { database, db } = createDatabase();
		database
			.prepare("INSERT INTO calendar_sync_state VALUES (?, ?, ?)")
			.run("meeting@kakuu.example", "old-token", "2026-12-28T00:00:00Z");
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(
				googleResponse({ access_token: "test-access-token-never-log" }),
			)
			.mockResolvedValueOnce(googleResponse({}, 410))
			.mockResolvedValueOnce(
				googleResponse({ access_token: "test-access-token-never-log" }),
			)
			.mockResolvedValueOnce(
				googleResponse({ items: [], nextSyncToken: "fresh-token" }),
			);
		try {
			await CalendarInvitationSyncRun({
				env: { DB: db, ...credentials },
				invitations: { receive: vi.fn(), cancelByCalendarEventId: vi.fn() },
				fetch,
			});
			expect(fetch).toHaveBeenCalledTimes(4);
			expect(
				new URL(String(fetch.mock.calls[3]?.[0])).searchParams.get("syncToken"),
			).toBeNull();
			expect(
				database
					.prepare(
						"SELECT sync_token FROM calendar_sync_state WHERE calendar_id = ?",
					)
					.get("meeting@kakuu.example"),
			).toMatchObject({ sync_token: "fresh-token" });
		} finally {
			database.close();
		}
	});

	it.each([
		"GOOGLE_CALENDAR_CLIENT_ID",
		"GOOGLE_CALENDAR_CLIENT_SECRET",
		"GOOGLE_CALENDAR_REFRESH_TOKEN",
		"MEETING_BOT_ADDRESS",
	])("names only the missing %s", async (name) => {
		const values = { ...credentials, [name]: "" };
		const error = await CalendarInvitationSyncRun({
			env: { DB: {} as never, ...values },
			invitations: { receive: vi.fn(), cancelByCalendarEventId: vi.fn() },
		}).catch((value) => value as Error);
		expect(error.message).toBe(name);
	});
});

it("skips calendar synchronization when all Google Calendar credentials are empty", async () => {
	const fetch = vi.fn();
	const invitations = { receive: vi.fn(), cancelByCalendarEventId: vi.fn() };
	const result = await CalendarInvitationSyncRun({
		env: {
			DB: {} as never,
			GOOGLE_CALENDAR_CLIENT_ID: "",
			GOOGLE_CALENDAR_CLIENT_SECRET: "",
			GOOGLE_CALENDAR_REFRESH_TOKEN: "",
			MEETING_BOT_ADDRESS: "",
		},
		invitations,
		fetch,
	});
	expect(result).toBeDefined();
	expect(fetch).not.toHaveBeenCalled();
	expect(invitations.receive).not.toHaveBeenCalled();
});
