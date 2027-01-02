import type { Meeting } from "../entity/Meeting";
export async function MeetingInvitationReceive(input: {
	botAddress: string;
	tenantSlug: string;
	calendarEventId: string;
	title: string;
	startsAt: string;
	endsAt: string;
	meetUrl: string;
	organizerEmail: string;
	attendees: { email: string; displayName: string | null }[];
	cancelled: boolean;
	existingMeeting: Meeting | null;
	tenant: { id: string; mailDomain: string | null };
	users: Array<{
		id: string;
		tenantId: string;
		name: string;
		email: string;
		organizationId: string | null;
	}>;
	defaultFacilitatorId: string | null;
	rootOrganizationId: string | null;
}) {
	if (
		input.existingMeeting &&
		input.existingMeeting.status !== "scheduled" &&
		input.existingMeeting.status !== "notJoining"
	)
		return { meeting: input.existingMeeting, participants: [] };
	const tenant = input.tenant;
	const existing = input.existingMeeting;
	const normalize = (value: string) => new Date(value).toISOString();

	const users = input.users ?? [];
	const bot = input.attendees.some(
		(a) => a.email.toLowerCase() === input.botAddress.toLowerCase(),
	);
	const organizer = users.find(
		(u) =>
			u.email.toLowerCase() === input.organizerEmail.toLowerCase() &&
			u.organizationId !== null,
	);
	const organizationId = organizer?.organizationId ?? input.rootOrganizationId;
	if (organizationId === null)
		throw new Error(
			"the tenant has no single top-level organization to hold the meeting",
		);
	const meeting: Meeting = {
		id: existing?.id ?? crypto.randomUUID(),
		tenantId: tenant.id,
		organizationId,
		calendarEventId: input.calendarEventId,
		title: input.title,
		startsAt: normalize(input.startsAt),
		endsAt: normalize(input.endsAt),
		meetUrl: input.meetUrl,
		status: input.cancelled || !bot ? "notJoining" : "scheduled",
		facilitatorId:
			input.cancelled || !bot
				? null
				: (existing?.facilitatorId ?? input.defaultFacilitatorId),
	};
	const participants = input.attendees
		.filter((a) => a.email.toLowerCase() !== input.botAddress.toLowerCase())
		.map(
			(a) =>
				({
					meetingId: meeting.id,
					name: a.displayName?.trim() || a.email,
					email: a.email,
					side:
						input.users.some(
							(u) => u.email.toLowerCase() === a.email.toLowerCase(),
						) ||
						(tenant.mailDomain !== null &&
							a.email.toLowerCase().endsWith(`@${tenant.mailDomain}`))
							? "internal"
							: "external",
				}) as const,
		);
	return { meeting, participants };
}
