import { describe, expect, it } from "vitest";
import { MeetingInvitationReceive } from "./MeetingInvitationReceive";

const baseInput = {
	botAddress: "bot@example.com",
	tenantSlug: "alpha",
	calendarEventId: "event-1",
	title: "Weekly sync",
	startsAt: "2027-01-05T01:00:00Z",
	endsAt: "2027-01-05T02:00:00Z",
	meetUrl: "https://meet.google.com/abc-wxyz-def",
	organizerEmail: "organizer@example.com",
	attendees: [
		{ email: "bot@example.com", displayName: null },
		{ email: "guest@client.test", displayName: "Guest" },
	],
	cancelled: false,
	existingMeeting: null,
	tenant: { id: "tenant-alpha", mailDomain: "example.com" },
	users: [],
	defaultFacilitatorId: null,
};

describe("MeetingInvitationReceive organization placement", () => {
	it.each([
		{
			name: "organizer with an organization is placed in that organization",
			users: [
				{
					id: "user-1",
					tenantId: "tenant-alpha",
					name: "Organizer",
					email: "organizer@example.com",
					organizationId: "org-sales",
				},
			],
			rootOrganizationId: "root-org",
			expected: "org-sales",
		},
		{
			name: "organizer without an organization is placed in the tenant top-level organization",
			users: [],
			rootOrganizationId: "root-org",
			expected: "root-org",
		},
		{
			name: "organizer listed without an organization uses the top-level organization",
			users: [
				{
					id: "user-1",
					tenantId: "tenant-alpha",
					name: "Organizer",
					email: "organizer@example.com",
					organizationId: null,
				},
			],
			rootOrganizationId: "root-org",
			expected: "root-org",
		},
	])("$name", async ({ users, rootOrganizationId, expected }) => {
		const { meeting } = await MeetingInvitationReceive({
			...baseInput,
			users,
			rootOrganizationId,
		});
		expect(meeting.organizationId).toBe(expected);
	});

	it.each([
		{ name: "zero top-level organizations", rootOrganizationId: null },
		{ name: "two or more top-level organizations", rootOrganizationId: null },
	])("refuses the invitation for $name", async ({ rootOrganizationId }) => {
		await expect(
			MeetingInvitationReceive({ ...baseInput, rootOrganizationId }),
		).rejects.toThrow(
			"the tenant has no single top-level organization to hold the meeting",
		);
	});
});
