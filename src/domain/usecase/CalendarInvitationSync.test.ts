import { describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "../entity/CalendarEvent";
import type { CalendarInvitation } from "../entity/CalendarInvitation";
import type {
	CalendarEventRepository,
	CalendarSyncStateRepository,
} from "./adapter-interface/repository/CalendarSync";
import { CalendarInvitationSync } from "./CalendarInvitationSync";
import {
	InMemoryTenantRepository,
	InMemoryUserRepository,
} from "./testing/inMemoryRepositories";

const tenant = (
	id: string,
	slug: string,
	mailDomain: string | null,
	status: "active" | "stopped" = "active",
) => ({
	id,
	slug,
	companyName: slug,
	mailDomain,
	retentionDays: 90,
	status,
});

const user = (id: string, tenantId: string, email: string) => ({
	id,
	tenantId,
	name: id,
	email,
	organizationId: `${tenantId}-organization`,
	status: "active" as const,
	passwordHash: null,
});

const event = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
	calendarEventId: "event-1",
	cancelled: false,
	allDay: false,
	title: "Planning",
	startsAt: "2026-12-29T01:00:00Z",
	endsAt: "2026-12-29T02:00:00Z",
	meetUrl: "https://meet.google.com/abc-defg-hij",
	organizerEmail: "owner@example.com",
	attendees: [
		{ email: "meeting@kakuu.example", displayName: null },
		{ email: "guest@example.com", displayName: "Guest" },
	],
	...overrides,
});

const run = async (
	events: CalendarEvent[],
	tenants = [tenant("tenant-a", "alpha", "example.com")],
	users = [user("owner", "tenant-a", "owner@example.com")],
	botAddress = "meeting@kakuu.example",
) => {
	const received: CalendarInvitation[] = [];
	const cancelled: string[] = [];
	const failures: unknown[] = [];
	const calendarEvents: CalendarEventRepository = {
		listChanges: vi.fn().mockResolvedValue({
			kind: "read",
			events,
			nextSyncToken: "next-token",
		}),
	};
	const syncState: CalendarSyncStateRepository = {
		findSyncToken: vi.fn().mockResolvedValue(null),
		saveSyncToken: vi.fn(),
		deleteSyncToken: vi.fn(),
	};
	const invitations = {
		receive: vi.fn(async (invitation: CalendarInvitation) => {
			received.push(invitation);
		}),
		cancelByCalendarEventId: vi.fn(async (id: string) => {
			cancelled.push(id);
		}),
	};
	const result = await CalendarInvitationSync({
		botAddress,
		calendarId: botAddress,
		calendarEvents,
		syncState,
		tenants: new InMemoryTenantRepository(tenants),
		users: new InMemoryUserRepository(users),
		invitations,
	});
	return {
		result,
		received,
		cancelled,
		failures,
		calendarEvents,
		syncState,
		invitations,
	};
};

describe("CalendarInvitationSync", () => {
	it("applies tenant selection and import filtering rules", async () => {
		const output = await run(
			[
				event(),
				event({ calendarEventId: "all-day", allDay: true }),
				event({ calendarEventId: "no-meet", meetUrl: null }),
				event({ calendarEventId: "missing-details", organizerEmail: null }),
				event({
					calendarEventId: "stopped",
					organizerEmail: "owner@stop.example.net",
				}),
				event({
					calendarEventId: "ambiguous",
					organizerEmail: "external@other.test",
					attendees: [
						{ email: "meeting@kakuu.example", displayName: null },
						{ email: "a@example.com", displayName: null },
						{ email: "b@example.net", displayName: null },
					],
				}),
				event({
					calendarEventId: "unmatched",
					organizerEmail: "external@other.test",
					attendees: [
						{ email: "meeting@kakuu.example", displayName: null },
						{ email: "nobody.test", displayName: null },
					],
				}),
			],
			[
				tenant("tenant-a", "alpha", "example.com"),
				tenant("tenant-b", "beta", "example.net"),
				tenant("tenant-stopped", "stopped", "stop.example.net", "stopped"),
			],
		);
		expect(output.received).toHaveLength(1);
		expect(output.received[0]).toEqual(
			expect.objectContaining({
				tenantSlug: "alpha",
				title: "Planning",
				cancelled: false,
				attendees: event().attendees,
			}),
		);
		expect(output.result.skipped).toEqual([
			{ calendarEventId: "all-day", reason: "allDayEvent" },
			{ calendarEventId: "no-meet", reason: "meetUrlMissing" },
			{ calendarEventId: "missing-details", reason: "detailsMissing" },
			{ calendarEventId: "stopped", reason: "tenantStopped" },
			{ calendarEventId: "ambiguous", reason: "tenantAmbiguous" },
			{ calendarEventId: "unmatched", reason: "tenantNotFound" },
		]);
		expect(output.cancelled).toEqual([
			"all-day",
			"no-meet",
			"ambiguous",
			"unmatched",
		]);
		expect(output.received[0]?.attendees).toContainEqual({
			email: "meeting@kakuu.example",
			displayName: null,
		});
	});

	it("uses case-insensitive organizer matching, falls back to one tenant attendee set, and handles cancellations without details", async () => {
		const output = await run([
			event({
				calendarEventId: "organizer-case",
				organizerEmail: "OWNER@EXAMPLE.COM",
			}),
			event({
				calendarEventId: "attendee-fallback",
				organizerEmail: "outside.test",
				attendees: [
					{
						email: "MEETING@KAKUU.EXA MPLE".replace(" ", ""),
						displayName: null,
					},
					{ email: "person@example.com", displayName: null },
				],
			}),
			event({
				calendarEventId: "cancelled",
				cancelled: true,
				title: null,
				startsAt: null,
				endsAt: null,
				meetUrl: null,
				organizerEmail: null,
				attendees: [],
			}),
		]);
		expect(output.result.receivedCount).toBe(2);
		expect(output.result.cancelledCount).toBe(1);
		expect(output.cancelled).toEqual(["cancelled"]);
	});

	it("resolves an external organizer through a tenant user attendee, rejects the bot as organizer, and receives detailed cancellations", async () => {
		const output = await run(
			[
				event({
					calendarEventId: "external-organizer",
					organizerEmail: "outside.test",
					attendees: [
						{ email: "meeting@kakuu.example", displayName: null },
						{ email: "person@other.test", displayName: "Person" },
					],
				}),
				event({
					calendarEventId: "bot-organizer",
					organizerEmail: "meeting@kakuu.example",
					attendees: [{ email: "meeting@kakuu.example", displayName: null }],
				}),
				event({
					calendarEventId: "cancelled-full",
					cancelled: true,
					organizerEmail: "owner@example.com",
				}),
			],
			[tenant("tenant-a", "alpha", "kakuu.example")],
			[
				user("person", "tenant-a", "person@other.test"),
				user("owner", "tenant-a", "owner@example.com"),
			],
		);
		expect(output.result.skipped).toEqual([
			{ calendarEventId: "bot-organizer", reason: "tenantNotFound" },
		]);
		expect(output.received).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					calendarEventId: "external-organizer",
					tenantSlug: "alpha",
				}),
				expect.objectContaining({
					calendarEventId: "cancelled-full",
					cancelled: true,
				}),
			]),
		);
	});

	it("resolves the tenant from a tenant organizer who is also listed as an attendee, when the only other guests are outside the tenant", async () => {
		const output = await run(
			[
				event({
					calendarEventId: "organizer-listed-as-attendee",
					organizerEmail: "owner@example.com",
					attendees: [
						{ email: "meeting@kakuu.example", displayName: null },
						{ email: "owner@example.com", displayName: "Owner" },
						{ email: "guest@client.test", displayName: "Guest" },
					],
				}),
			],
			[tenant("tenant-a", "alpha", "example.com")],
			[user("owner", "tenant-a", "owner@example.com")],
		);
		expect(output.result.skipped).toEqual([]);
		expect(output.received).toEqual([
			expect.objectContaining({
				calendarEventId: "organizer-listed-as-attendee",
				tenantSlug: "alpha",
			}),
		]);
	});

	it("continues after receiver failures and does not advance the token", async () => {
		const syncState: CalendarSyncStateRepository = {
			findSyncToken: vi.fn().mockResolvedValue("old-token"),
			saveSyncToken: vi.fn(),
			deleteSyncToken: vi.fn(),
		};
		const calendarEvents: CalendarEventRepository = {
			listChanges: vi.fn().mockResolvedValue({
				kind: "read",
				events: [event(), event({ calendarEventId: "event-2" })],
				nextSyncToken: "new-token",
			}),
		};
		const receive = vi
			.fn()
			.mockRejectedValueOnce(new Error("receiver failed"))
			.mockResolvedValueOnce(undefined);
		const result = await CalendarInvitationSync({
			botAddress: "meeting@kakuu.example",
			calendarId: "calendar",
			calendarEvents,
			syncState,
			tenants: new InMemoryTenantRepository([
				tenant("tenant-a", "alpha", "example.com"),
			]),
			users: new InMemoryUserRepository([
				user("owner", "tenant-a", "owner@example.com"),
			]),
			invitations: { receive, cancelByCalendarEventId: vi.fn() },
		});
		expect(receive).toHaveBeenCalledTimes(2);
		expect(result.failures).toHaveLength(1);
		expect(syncState.saveSyncToken).not.toHaveBeenCalled();
	});

	it("restarts from a full read after an expired sync token", async () => {
		const syncState: CalendarSyncStateRepository = {
			findSyncToken: vi.fn().mockResolvedValue("expired"),
			saveSyncToken: vi.fn(),
			deleteSyncToken: vi.fn(),
		};
		const calendarEvents: CalendarEventRepository = {
			listChanges: vi
				.fn()
				.mockResolvedValueOnce({ kind: "syncTokenExpired" })
				.mockResolvedValueOnce({
					kind: "read",
					events: [],
					nextSyncToken: "fresh",
				}),
		};
		await CalendarInvitationSync({
			botAddress: "meeting@kakuu.example",
			calendarId: "calendar",
			calendarEvents,
			syncState,
			tenants: new InMemoryTenantRepository(),
			users: new InMemoryUserRepository(),
			invitations: { receive: vi.fn(), cancelByCalendarEventId: vi.fn() },
		});
		expect(syncState.deleteSyncToken).toHaveBeenCalledWith("calendar");
		expect(calendarEvents.listChanges).toHaveBeenNthCalledWith(2, {
			calendarId: "calendar",
			syncToken: null,
		});
		expect(syncState.saveSyncToken).toHaveBeenCalledWith("calendar", "fresh");
	});

	it("uses the configured bot address when resolving and forwarding invitations", async () => {
		const output = await run(
			[
				event({
					organizerEmail: "bot@kakuu.example",
					attendees: [{ email: "bot@kakuu.example", displayName: null }],
				}),
			],
			[tenant("tenant-a", "alpha", "kakuu.example")],
			[user("owner", "tenant-a", "owner@kakuu.example")],
			"bot@kakuu.example",
		);
		expect(output.result.skipped).toEqual([
			{ calendarEventId: "event-1", reason: "tenantNotFound" },
		]);
		expect(output.received).toEqual([]);
	});
});
