import { CalendarInvitationSync } from "../../../domain/usecase/CalendarInvitationSync";
import type { CalendarInvitationReceiver } from "../../../domain/usecase/adapter-interface/repository/CalendarSync";
import { D1TenantRepository } from "../../repository/d1/D1TenantRepository";
import { D1UserRepository } from "../../repository/d1/D1UserRepository";
import { D1CalendarSyncStateRepository } from "../../repository/d1/D1CalendarSyncStateRepository";
import type { D1RepositoryDatabase } from "../../repository/d1/D1RepositoryDatabase";
import { GoogleCalendarEventRepository } from "../../repository/google/GoogleCalendarEventRepository";
export type CalendarInvitationSyncEnv = {
	DB: D1RepositoryDatabase;
	GOOGLE_CALENDAR_CLIENT_ID: string;
	GOOGLE_CALENDAR_CLIENT_SECRET: string;
	GOOGLE_CALENDAR_REFRESH_TOKEN: string;
	MEETING_BOT_ADDRESS?: string;
};
export async function CalendarInvitationSyncRun(input: {
	env: CalendarInvitationSyncEnv;
	invitations?: CalendarInvitationReceiver;
	fetch?: typeof fetch;
	now?: () => Date;
}): Promise<Awaited<ReturnType<typeof CalendarInvitationSync>>> {
	const calendarCredentials = [
		input.env.GOOGLE_CALENDAR_CLIENT_ID,
		input.env.GOOGLE_CALENDAR_CLIENT_SECRET,
		input.env.GOOGLE_CALENDAR_REFRESH_TOKEN,
	];
	if (calendarCredentials.every((value) => !value))
		return { receivedCount: 0, cancelledCount: 0, skipped: [], failures: [] };
	for (const name of [
		"GOOGLE_CALENDAR_CLIENT_ID",
		"GOOGLE_CALENDAR_CLIENT_SECRET",
		"GOOGLE_CALENDAR_REFRESH_TOKEN",
	] as const)
		if (!input.env[name]) throw new Error(name);
	if (!input.env.MEETING_BOT_ADDRESS) throw new Error("MEETING_BOT_ADDRESS");
	if (!input.invitations) throw new Error("MEETING_BOT_ADDRESS");
	const result = await CalendarInvitationSync({
		botAddress: input.env.MEETING_BOT_ADDRESS,
		calendarId: input.env.MEETING_BOT_ADDRESS,
		calendarEvents: new GoogleCalendarEventRepository({
			clientId: input.env.GOOGLE_CALENDAR_CLIENT_ID,
			clientSecret: input.env.GOOGLE_CALENDAR_CLIENT_SECRET,
			refreshToken: input.env.GOOGLE_CALENDAR_REFRESH_TOKEN,
			fetch: input.fetch,
			now: input.now,
		}),
		syncState: new D1CalendarSyncStateRepository(input.env.DB, {
			nowIso: () => (input.now ?? (() => new Date()))().toISOString(),
		}),
		tenants: new D1TenantRepository(input.env.DB),
		users: new D1UserRepository(input.env.DB),
		invitations: input.invitations,
	});
	for (const skipped of result.skipped)
		console.warn(
			JSON.stringify({
				event: "calendarInvitationSkipped",
				calendarEventId: skipped.calendarEventId,
				reason: skipped.reason,
			}),
		);
	if (result.failures.length)
		throw new AggregateError(
			result.failures.map(
				(failure) =>
					new Error(`calendar event ${failure.calendarEventId} failed`, {
						cause: failure.error,
					}),
			),
			`calendar invitation sync failed for ${result.failures.length} events`,
		);
	return result;
}
