import { describe, expect, it, vi } from "vitest";
import { GoogleCalendarEventRepository } from "./GoogleCalendarEventRepository";

const credentials = {
	clientId: "test-client-id-never-log",
	clientSecret: "test-client-secret-never-log",
	refreshToken: "test-refresh-token-never-log",
};

const response = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status });

describe("GoogleCalendarEventRepository", () => {
	it("refreshes the token, constructs stable full and incremental requests, maps events, and paginates", async () => {
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(
				response({ access_token: "test-access-token-never-log" }),
			)
			.mockResolvedValueOnce(
				response({
					items: [
						{
							id: "event-1",
							summary: "Meet",
							status: "confirmed",
							start: { dateTime: "2026-12-29T01:00:00Z" },
							end: { dateTime: "2026-12-29T02:00:00Z" },
							hangoutLink: "https://meet.google.com/abc-defg-hij",
							organizer: { email: "owner@example.com" },
							attendees: [
								{ email: "meeting@kakuu.example", displayName: "Bot" },
								{ email: "resource@example.com", resource: true },
								{ displayName: "No email" },
							],
						},
					],
					nextPageToken: "page-2",
				}),
			)
			.mockResolvedValueOnce(
				response({
					items: [{ id: "event-2", status: "cancelled" }],
					nextSyncToken: "new-token",
				}),
			);
		const repository = new GoogleCalendarEventRepository({
			...credentials,
			fetch,
			now: () => new Date("2026-12-28T12:00:00.000Z"),
		});
		const full = await repository.listChanges({
			calendarId: "meeting@kakuu.example",
			syncToken: null,
		});
		expect(full).toEqual({
			kind: "read",
			nextSyncToken: "new-token",
			events: [
				{
					calendarEventId: "event-1",
					cancelled: false,
					allDay: false,
					title: "Meet",
					startsAt: "2026-12-29T01:00:00Z",
					endsAt: "2026-12-29T02:00:00Z",
					meetUrl: "https://meet.google.com/abc-defg-hij",
					organizerEmail: "owner@example.com",
					attendees: [{ email: "meeting@kakuu.example", displayName: "Bot" }],
				},
				{
					calendarEventId: "event-2",
					cancelled: true,
					allDay: false,
					title: null,
					startsAt: null,
					endsAt: null,
					meetUrl: null,
					organizerEmail: null,
					attendees: [],
				},
			],
		});
		const tokenRequest = fetch.mock.calls[0];
		expect(tokenRequest[0]).toBe("https://oauth2.googleapis.com/token");
		expect(tokenRequest[1]?.headers).toEqual({
			"Content-Type": "application/x-www-form-urlencoded",
		});
		expect(String(tokenRequest[1]?.body)).toContain("grant_type=refresh_token");
		expect(String(tokenRequest[1]?.body)).toContain(
			"client_id=test-client-id-never-log",
		);
		const firstEventsUrl = new URL(String(fetch.mock.calls[1][0]));
		expect(firstEventsUrl.searchParams.get("singleEvents")).toBe("true");
		expect(firstEventsUrl.searchParams.get("showDeleted")).toBe("true");
		expect(firstEventsUrl.searchParams.get("maxResults")).toBe("2500");
		expect(firstEventsUrl.searchParams.get("timeMin")).toBe(
			"2026-12-28T12:00:00.000Z",
		);
		expect(firstEventsUrl.searchParams.get("pageToken")).toBeNull();
		const secondEventsUrl = new URL(String(fetch.mock.calls[2][0]));
		expect(secondEventsUrl.searchParams.get("pageToken")).toBe("page-2");
		expect(secondEventsUrl.searchParams.get("timeMin")).toBe(
			"2026-12-28T12:00:00.000Z",
		);
	});

	it("uses syncToken instead of timeMin and retries a 410 as a full sync", async () => {
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(
				response({ access_token: "test-access-token-never-log" }),
			)
			.mockResolvedValueOnce(response({}, 410))
			.mockResolvedValueOnce(
				response({ access_token: "test-access-token-never-log" }),
			)
			.mockResolvedValueOnce(
				response({ items: [], nextSyncToken: "fresh-token" }),
			);
		const repository = new GoogleCalendarEventRepository({
			...credentials,
			fetch,
			now: () => new Date("2026-12-28T12:00:00.000Z"),
		});
		expect(
			await repository.listChanges({
				calendarId: "calendar/id",
				syncToken: "old-sync-token",
			}),
		).toEqual({ kind: "syncTokenExpired" });
		expect(fetch).toHaveBeenCalledTimes(2);
		await expect(
			repository.listChanges({ calendarId: "calendar/id", syncToken: null }),
		).resolves.toEqual({
			kind: "read",
			events: [],
			nextSyncToken: "fresh-token",
		});
		const url = new URL(String(fetch.mock.calls[3][0]));
		expect(url.pathname).toContain("calendar%2Fid");
		expect(url.searchParams.get("timeMin")).toBe("2026-12-28T12:00:00.000Z");
		expect(url.searchParams.get("syncToken")).toBeNull();
	});

	it.each([401, 500, 410])(
		"throws a safe error for HTTP %s",
		async (status) => {
			const fetch = vi
				.fn()
				.mockResolvedValueOnce(
					response({ access_token: "test-access-token-never-log" }),
				)
				.mockResolvedValueOnce(
					response({ error: "secret-response-body" }, status),
				);
			const repository = new GoogleCalendarEventRepository(
				credentialsWithFetch(fetch),
			);
			const error = await repository
				.listChanges({ calendarId: "calendar", syncToken: null })
				.catch((value) => value as Error);
			expect(error.message).toContain(String(status));
			expect(error.message).not.toContain("test-client-secret-never-log");
			expect(error.message).not.toContain("test-refresh-token-never-log");
			expect(error.message).not.toContain("test-access-token-never-log");
			expect(error.message).not.toContain("secret-response-body");
		},
	);

	it("maps all-day events and Meet conference entry points", async () => {
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(
				response({ access_token: "test-access-token-never-log" }),
			)
			.mockResolvedValueOnce(
				response({
					items: [
						{
							id: "all-day",
							start: { date: "2026-12-29" },
							end: { date: "2026-12-30" },
							conferenceData: {
								entryPoints: [
									{
										entryPointType: "video",
										uri: "https://meet.google.com/xyz-abcd-efg",
									},
								],
							},
						},
					],
					nextSyncToken: "token",
				}),
			);
		const repository = new GoogleCalendarEventRepository({
			...credentials,
			fetch,
			now: () => new Date("2026-12-28T12:00:00.000Z"),
		});
		await expect(
			repository.listChanges({ calendarId: "calendar", syncToken: null }),
		).resolves.toEqual({
			kind: "read",
			nextSyncToken: "token",
			events: [
				{
					calendarEventId: "all-day",
					cancelled: false,
					allDay: true,
					title: null,
					startsAt: null,
					endsAt: null,
					meetUrl: "https://meet.google.com/xyz-abcd-efg",
					organizerEmail: null,
					attendees: [],
				},
			],
		});
	});

	it("includes a safe token endpoint error code without secrets", async () => {
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(response({ error: "invalid_grant" }, 400));
		const repository = new GoogleCalendarEventRepository({
			...credentials,
			fetch,
		});
		const error = await repository
			.listChanges({ calendarId: "calendar", syncToken: null })
			.catch((value) => value as Error);
		expect(error.message).toContain("400");
		expect(error.message).toContain("invalid_grant");
		expect(error.message).not.toContain(credentials.clientSecret);
		expect(error.message).not.toContain(credentials.refreshToken);
	});
});

const credentialsWithFetch = (fetch: typeof globalThis.fetch) => ({
	...credentials,
	fetch,
});
