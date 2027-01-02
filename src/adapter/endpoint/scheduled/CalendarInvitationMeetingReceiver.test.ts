import { describe, expect, it } from "vitest";
import { CalendarInvitationSync } from "../../../domain/usecase/CalendarInvitationSync";
import {
	InMemoryMeetingFacilitatorRepository,
	InMemoryMeetingRepository,
	InMemoryOrganizationRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";

const tenant = {
	id: "tenant-a",
	slug: "alpha",
	companyName: "Alpha",
	mailDomain: "example.com",
	retentionDays: 90,
	status: "active" as const,
};
const user = {
	id: "user-a",
	tenantId: "tenant-a",
	name: "Owner",
	email: "owner@example.com",
	organizationId: "org-a",
	status: "active" as const,
	passwordHash: null,
};
const facilitator = {
	id: "facilitator-a",
	tenantId: "tenant-a",
	name: "Bot",
	purpose: "Facilitation",
	inviteEmail: "bot@example.com",
	voice: "marin",
	isDefault: true,
	iconKey: null,
	cameraImageKey: null,
	lines: [],
	facilitation: {
		opening: "",
		agendaHandOff: "",
		timeKeeping: "",
		closing: "",
		free: "",
	},
	joinCondition: "always" as const,
	joinTiming: "atStart" as const,
	consentCriterion: "oneExternalParticipant" as const,
};
const event = (overrides: Record<string, unknown> = {}) => ({
	calendarEventId: "event-1",
	cancelled: false,
	allDay: false,
	title: "Planning",
	startsAt: "2026-12-29T01:00:00Z",
	endsAt: "2026-12-29T02:00:00Z",
	meetUrl: "https://meet.google.com/abc-defg-hij",
	organizerEmail: "owner@example.com",
	attendees: [{ email: "meeting@kakuu.example", displayName: null }],
	...overrides,
});

describe("CalendarInvitationMeetingReceiver", () => {
	it.each([
		["meet URL removed", { meetUrl: null }],
		["all-day event", { allDay: true }],
		[
			"bot removed from guests",
			{ attendees: [{ email: "guest@example.com", displayName: "Guest" }] },
		],
		[
			"tenant no longer matches",
			{ organizerEmail: "unknown@outside.test", attendees: [] },
		],
	] as const)(
		"turns an imported scheduled meeting into notJoining when %s",
		async (_name, overrides) => {
			const { CalendarInvitationMeetingReceiver } = await import(
				"./CalendarInvitationMeetingReceiver"
			);
			const meetings = new InMemoryMeetingRepository([
				{
					id: "meeting-1",
					tenantId: "tenant-a",
					organizationId: "org-a",
					calendarEventId: "event-1",
					title: "Planning",
					startsAt: "2026-12-29T01:00:00Z",
					endsAt: "2026-12-29T02:00:00Z",
					meetUrl: "https://meet.google.com/abc-defg-hij",
					status: "scheduled",
					facilitatorId: "facilitator-a",
				},
			]);
			const receiver = CalendarInvitationMeetingReceiver({
				botAddress: "meeting@kakuu.example",
				tenants: new InMemoryTenantRepository([tenant]),
				meetings,
				facilitators: new InMemoryMeetingFacilitatorRepository([facilitator]),
				users: new InMemoryUserRepository([user]),
				organizations: new InMemoryOrganizationRepository(),
			});
			await CalendarInvitationSync({
				botAddress: "meeting@kakuu.example",
				calendarId: "meeting@kakuu.example",
				calendarEvents: {
					listChanges: async () => ({
						kind: "read",
						events: [event(overrides)],
						nextSyncToken: "next",
					}),
				},
				syncState: {
					findSyncToken: async () => null,
					saveSyncToken: async () => undefined,
					deleteSyncToken: async () => undefined,
				},
				tenants: new InMemoryTenantRepository([tenant]),
				users: new InMemoryUserRepository([user]),
				invitations: receiver,
			});
			expect((await meetings.findById("meeting-1"))?.status).toBe("notJoining");
		},
	);

	it("cancelling an unknown event succeeds without personal data in errors", async () => {
		const { CalendarInvitationMeetingReceiver } = await import(
			"./CalendarInvitationMeetingReceiver"
		);
		const receiver = CalendarInvitationMeetingReceiver({
			botAddress: "meeting@kakuu.example",
			tenants: new InMemoryTenantRepository([tenant]),
			meetings: new InMemoryMeetingRepository(),
			facilitators: new InMemoryMeetingFacilitatorRepository(),
			users: new InMemoryUserRepository([user]),
			organizations: new InMemoryOrganizationRepository(),
		});
		await expect(
			receiver.cancelByCalendarEventId("unknown-event"),
		).resolves.toBeUndefined();
	});

	it("rejects a stopped tenant without exposing invitation personal data", async () => {
		const { CalendarInvitationMeetingReceiver } = await import(
			"./CalendarInvitationMeetingReceiver"
		);
		const receiver = CalendarInvitationMeetingReceiver({
			botAddress: "meeting@kakuu.example",
			tenants: new InMemoryTenantRepository([{ ...tenant, status: "stopped" }]),
			meetings: new InMemoryMeetingRepository(),
			facilitators: new InMemoryMeetingFacilitatorRepository([facilitator]),
			users: new InMemoryUserRepository([user]),
			organizations: new InMemoryOrganizationRepository(),
		});
		const error = await receiver
			.receive({
				tenantSlug: "alpha",
				calendarEventId: "stopped-event",
				title: "Confidential title",
				startsAt: "2026-12-29T01:00:00Z",
				endsAt: "2026-12-29T02:00:00Z",
				meetUrl: "https://meet.google.com/abc-defg-hij",
				organizerEmail: "owner@example.com",
				attendees: [
					{ email: "person@example.com", displayName: "Private Person" },
				],
				cancelled: false,
			})
			.catch((value: unknown) => value as Error);
		expect(error.message).toContain("stopped-event");
		expect(error.message).not.toContain("Confidential title");
		expect(error.message).not.toContain("Private Person");
		expect(error.message).not.toContain("person@example.com");
	});
});
