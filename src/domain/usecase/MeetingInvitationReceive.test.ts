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

describe("MeetingInvitationReceive organization placement without a top-level organization", () => {
	it.each([
		{
			name: "organizer missing from users and no top-level organization throws",
			users: [],
			rootOrganizationId: null,
			expectedError: true,
		},
		{
			name: "organizer with an organization is placed even without a top-level organization",
			users: [
				{
					id: "user-1",
					tenantId: "tenant-alpha",
					name: "Organizer",
					email: "organizer@example.com",
					organizationId: "org-sales",
				},
			],
			rootOrganizationId: null,
			expectedError: false,
			expected: "org-sales",
		},
	])(
		"$name",
		async ({ users, rootOrganizationId, expectedError, expected }) => {
			const run = MeetingInvitationReceive({
				...baseInput,
				users,
				rootOrganizationId,
			});
			if (expectedError) {
				await expect(run).rejects.toThrow(
					"the tenant has no single top-level organization to hold the meeting",
				);
				return;
			}
			const { meeting } = await run;
			expect(meeting.organizationId).toBe(expected);
		},
	);
});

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
});
