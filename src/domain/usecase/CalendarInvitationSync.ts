import type { CalendarEvent } from "../entity/CalendarEvent";
import type {
	CalendarInvitation,
	CalendarInvitationSkipReason,
} from "../entity/CalendarInvitation";
import type {
	TenantRepository,
	UserRepository,
} from "./adapter-interface/repository";
import type {
	CalendarEventRepository,
	CalendarInvitationReceiver,
	CalendarSyncStateRepository,
} from "./adapter-interface/repository/CalendarSync";
const normalizedEmail = (email: string) => email.toLowerCase();
const emailDomain = (email: string) =>
	email.slice(email.lastIndexOf("@") + 1).toLowerCase();
type CalendarInvitationResolution =
	| { kind: "invitation"; invitation: CalendarInvitation }
	| { kind: "skipped"; reason: CalendarInvitationSkipReason };
export async function CalendarInvitationSync(input: {
	botAddress: string;
	calendarId: string;
	calendarEvents: CalendarEventRepository;
	syncState: CalendarSyncStateRepository;
	tenants: Pick<TenantRepository, "list">;
	users: Pick<UserRepository, "listByTenant">;
	invitations: CalendarInvitationReceiver;
}): Promise<{
	receivedCount: number;
	cancelledCount: number;
	skipped: { calendarEventId: string; reason: CalendarInvitationSkipReason }[];
	failures: { calendarEventId: string; error: unknown }[];
}> {
	let result = await input.calendarEvents.listChanges({
		calendarId: input.calendarId,
		syncToken: await input.syncState.findSyncToken(input.calendarId),
	});
	if (result.kind === "syncTokenExpired") {
		await input.syncState.deleteSyncToken(input.calendarId);
		result = await input.calendarEvents.listChanges({
			calendarId: input.calendarId,
			syncToken: null,
		});
	}
	if (result.kind === "syncTokenExpired")
		throw new Error("sync token expired during full sync");
	const tenants = await input.tenants.list();
	const usersByTenant = new Map<
		string,
		Awaited<ReturnType<UserRepository["listByTenant"]>>
	>();
	for (const tenant of tenants)
		usersByTenant.set(tenant.id, await input.users.listByTenant(tenant.id));
	const resolve = (
		calendarEvent: CalendarEvent,
	): CalendarInvitationResolution => {
		if (calendarEvent.allDay) return { kind: "skipped", reason: "allDayEvent" };
		if (calendarEvent.meetUrl === null)
			return { kind: "skipped", reason: "meetUrlMissing" };
		if (
			calendarEvent.organizerEmail === null ||
			calendarEvent.startsAt === null ||
			calendarEvent.endsAt === null
		)
			return { kind: "skipped", reason: "detailsMissing" };
		const organizerEmail = normalizedEmail(calendarEvent.organizerEmail);
		const organizerIsSelfInvite = calendarEvent.attendees.some(
			(attendee) => normalizedEmail(attendee.email) === organizerEmail,
		);
		const directTenants =
			organizerEmail === input.botAddress.toLowerCase() || organizerIsSelfInvite
				? []
				: tenants.filter(
						(tenant) =>
							(usersByTenant.get(tenant.id) ?? []).some(
								(user) => normalizedEmail(user.email) === organizerEmail,
							) ||
							(tenant.mailDomain !== null &&
								emailDomain(organizerEmail) ===
									tenant.mailDomain.toLowerCase()),
					);
		const attendeeEmails = calendarEvent.attendees
			.filter(
				(attendee) =>
					normalizedEmail(attendee.email) !== input.botAddress.toLowerCase() &&
					normalizedEmail(attendee.email) !== organizerEmail,
			)
			.map((attendee) => normalizedEmail(attendee.email));
		const matchingTenants =
			directTenants.length > 0
				? directTenants
				: tenants.filter((tenant) =>
						attendeeEmails.some(
							(attendeeEmail) =>
								(usersByTenant.get(tenant.id) ?? []).some(
									(user) => normalizedEmail(user.email) === attendeeEmail,
								) ||
								(tenant.mailDomain !== null &&
									emailDomain(attendeeEmail) ===
										tenant.mailDomain.toLowerCase()),
						),
					);
		if (matchingTenants.length === 0)
			return { kind: "skipped", reason: "tenantNotFound" };
		if (matchingTenants.length > 1)
			return { kind: "skipped", reason: "tenantAmbiguous" };
		const tenant = matchingTenants[0];
		if (tenant.status !== "active")
			return { kind: "skipped", reason: "tenantStopped" };
		return {
			kind: "invitation",
			invitation: {
				tenantSlug: tenant.slug,
				calendarEventId: calendarEvent.calendarEventId,
				title: calendarEvent.title ?? "",
				startsAt: calendarEvent.startsAt,
				endsAt: calendarEvent.endsAt,
				meetUrl: calendarEvent.meetUrl,
				organizerEmail: calendarEvent.organizerEmail,
				attendees: calendarEvent.attendees,
				cancelled: false,
			},
		};
	};
	const skipped: {
			calendarEventId: string;
			reason: CalendarInvitationSkipReason;
		}[] = [],
		failures: { calendarEventId: string; error: unknown }[] = [];
	let receivedCount = 0,
		cancelledCount = 0;
	for (const calendarEvent of result.events) {
		const resolution = resolve(calendarEvent);
		if (calendarEvent.cancelled) {
			try {
				if (resolution.kind === "invitation")
					await input.invitations.receive({
						...resolution.invitation,
						cancelled: true,
					});
				else
					await input.invitations.cancelByCalendarEventId(
						calendarEvent.calendarEventId,
					);
				cancelledCount++;
			} catch (error) {
				failures.push({
					calendarEventId: calendarEvent.calendarEventId,
					error,
				});
			}
		} else if (resolution.kind === "skipped") {
			skipped.push({
				calendarEventId: calendarEvent.calendarEventId,
				reason: resolution.reason,
			});
			if (
				[
					"meetUrlMissing",
					"allDayEvent",
					"tenantNotFound",
					"tenantAmbiguous",
				].includes(resolution.reason)
			) {
				try {
					await input.invitations.cancelByCalendarEventId(
						calendarEvent.calendarEventId,
					);
				} catch (error) {
					failures.push({
						calendarEventId: calendarEvent.calendarEventId,
						error,
					});
				}
			}
		} else {
			try {
				await input.invitations.receive(resolution.invitation);
				receivedCount++;
			} catch (error) {
				failures.push({
					calendarEventId: calendarEvent.calendarEventId,
					error,
				});
			}
		}
	}
	if (failures.length === 0)
		await input.syncState.saveSyncToken(input.calendarId, result.nextSyncToken);
	return { receivedCount, cancelledCount, skipped, failures };
}
