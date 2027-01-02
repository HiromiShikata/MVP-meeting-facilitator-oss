import { describe, expect, it } from "vitest";
import {
	InMemoryMeetingFacilitatorRepository,
	InMemoryMeetingRepository,
	InMemoryOrganizationRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
} from "./testing/inMemoryRepositories";

const invitation = {
	tenantSlug: "alpha",
	calendarEventId: "event-1",
	title: "Private meeting title",
	startsAt: "2026-12-29T01:00:00Z",
	endsAt: "2026-12-29T02:00:00Z",
	meetUrl: "https://meet.google.com/abc-defg-hij",
	organizerEmail: "owner@example.com",
	attendees: [{ email: "person@example.com", displayName: "Private Person" }],
	cancelled: false,
} as const;

describe("meeting invitation use cases", () => {
	it.each([
		{
			name: "zero top-level organizations",
			organizations: [],
			expectedOrganizationId: null,
		},
		{
			name: "one top-level organization",
			organizations: [
				{ id: "org-root", tenantId: "tenant-a", name: "Root", parentId: null },
			],
			expectedOrganizationId: "org-root",
		},
		{
			name: "two or more top-level organizations",
			organizations: [
				{
					id: "org-root-a",
					tenantId: "tenant-a",
					name: "Root A",
					parentId: null,
				},
				{
					id: "org-root-b",
					tenantId: "tenant-a",
					name: "Root B",
					parentId: null,
				},
			],
			expectedOrganizationId: null,
		},
	])(
		"derives the root organization for $name",
		async ({ organizations, expectedOrganizationId }) => {
			const { MeetingInvitationStore } = await import(
				"./MeetingInvitationStore"
			);
			const meetings = new InMemoryMeetingRepository();
			const store = new MeetingInvitationStore({
				botAddress: "bot@example.com",
				tenants: new InMemoryTenantRepository([
					{
						id: "tenant-a",
						slug: "alpha",
						companyName: "Alpha",
						status: "active",
						mailDomain: "example.com",
						retentionDays: 90,
					},
				]),
				meetings,
				facilitators: new InMemoryMeetingFacilitatorRepository(),
				users: new InMemoryUserRepository([
					{
						id: "user-a",
						tenantId: "tenant-a",
						name: "Owner",
						email: "owner@example.com",
						organizationId: null,
						status: "active",
						passwordHash: null,
					},
				]),
				organizations: new InMemoryOrganizationRepository(organizations),
			});

			if (expectedOrganizationId === null) {
				await expect(store.run(invitation)).rejects.toThrow(
					"the tenant has no single top-level organization to hold the meeting",
				);
				return;
			}

			const stored = await store.run(invitation);
			expect(stored.outcome).toBe("stored");
			if (stored.outcome !== "stored") return;
			expect((await meetings.findById(stored.meetingId))?.organizationId).toBe(
				expectedOrganizationId,
			);
		},
	);

	it("stores through saveFromInvitation and replaces participants only after save", async () => {
		const { MeetingInvitationStore } = await import("./MeetingInvitationStore");
		const meetings = new InMemoryMeetingRepository();
		const tenants = new InMemoryTenantRepository([
			{
				id: "tenant-a",
				slug: "alpha",
				companyName: "Alpha",
				status: "active",
				mailDomain: "example.com",
				retentionDays: 90,
			},
		]);
		const users = new InMemoryUserRepository([
			{
				id: "user-a",
				tenantId: "tenant-a",
				name: "Owner",
				email: "owner@example.com",
				organizationId: "org-a",
				status: "active",
				passwordHash: null,
			},
		]);
		const facilitators = new InMemoryMeetingFacilitatorRepository([
			{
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
				joinCondition: "always",
				joinTiming: "atStart",
				consentCriterion: "oneExternalParticipant",
			},
		]);
		const store = new MeetingInvitationStore({
			botAddress: "bot@example.com",
			tenants,
			meetings,
			facilitators,
			users,
			organizations: new InMemoryOrganizationRepository(),
		});
		await expect(store.run(invitation)).resolves.toMatchObject({
			outcome: "stored",
		});
		const storedMeetings = await meetings.listByTenant("tenant-a");
		expect(storedMeetings).toHaveLength(1);
		const storedMeeting = storedMeetings[0];
		if (!storedMeeting) throw new Error("stored meeting missing");
		expect(await meetings.listParticipants(storedMeeting.id)).toHaveLength(1);
	});

	it("returns tenant outcomes without saving", async () => {
		const { MeetingInvitationStore } = await import("./MeetingInvitationStore");
		for (const outcome of ["tenantNotFound", "tenantStopped"] as const) {
			const store = new MeetingInvitationStore({
				botAddress: "bot@example.com",
				tenants: new InMemoryTenantRepository(
					outcome === "tenantNotFound"
						? []
						: [
								{
									id: "tenant-a",
									slug: "alpha",
									companyName: "Alpha",
									status: "stopped",
									mailDomain: "example.com",
									retentionDays: 90,
								},
							],
				),
				meetings: new InMemoryMeetingRepository(),
				facilitators: new InMemoryMeetingFacilitatorRepository(),
				users: new InMemoryUserRepository(),
				organizations: new InMemoryOrganizationRepository(),
			});
			expect(await store.run(invitation)).toEqual({ outcome });
		}
	});

	it("cancels only scheduled meetings and ignores unknown events", async () => {
		const { MeetingInvitationCancel } = await import(
			"./MeetingInvitationCancel"
		);
		const meetings = new InMemoryMeetingRepository([
			{
				id: "scheduled",
				tenantId: "tenant-a",
				organizationId: "org-a",
				calendarEventId: "event-1",
				title: "Scheduled",
				startsAt: "2026-12-29T01:00:00Z",
				endsAt: "2026-12-29T02:00:00Z",
				meetUrl: "https://meet.google.com/a",
				status: "scheduled",
				facilitatorId: "facilitator-a",
			},
			{
				id: "completed",
				tenantId: "tenant-b",
				organizationId: "org-b",
				calendarEventId: "event-1",
				title: "Completed",
				startsAt: "2026-12-29T01:00:00Z",
				endsAt: "2026-12-29T02:00:00Z",
				meetUrl: "https://meet.google.com/b",
				status: "completedTranscriptOnly",
				facilitatorId: "facilitator-b",
			},
		]);
		const cancel = new MeetingInvitationCancel({
			tenants: new InMemoryTenantRepository([
				{
					id: "tenant-a",
					slug: "alpha",
					companyName: "Alpha",
					status: "active",
					mailDomain: "example.com",
					retentionDays: 90,
				},
				{
					id: "tenant-b",
					slug: "beta",
					companyName: "Beta",
					status: "active",
					mailDomain: "example.net",
					retentionDays: 90,
				},
			]),
			meetings,
		});
		await cancel.run("event-1");
		expect((await meetings.findById("scheduled"))?.status).toBe("notJoining");
		expect((await meetings.findById("scheduled"))?.facilitatorId).toBeNull();
		expect((await meetings.findById("completed"))?.status).toBe(
			"completedTranscriptOnly",
		);
	});
});
