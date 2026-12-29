import type { CalendarEvent } from "../../../entity/CalendarEvent";
import type { CalendarInvitation } from "../../../entity/CalendarInvitation";
import type { TenantRepository, UserRepository } from "./index";
export type CalendarEventReadResult =
	| { kind: "read"; events: CalendarEvent[]; nextSyncToken: string }
	| { kind: "syncTokenExpired" };
export interface CalendarEventRepository {
	listChanges(input: {
		calendarId: string;
		syncToken: string | null;
	}): Promise<CalendarEventReadResult>;
}
export interface CalendarSyncStateRepository {
	findSyncToken(calendarId: string): Promise<string | null>;
	saveSyncToken(calendarId: string, syncToken: string): Promise<void>;
	deleteSyncToken(calendarId: string): Promise<void>;
}
export interface CalendarInvitationReceiver {
	receive(invitation: CalendarInvitation): Promise<void>;
	cancelByCalendarEventId(calendarEventId: string): Promise<void>;
}
export type CalendarTenantRepository = Pick<TenantRepository, "list">;
export type CalendarUserRepository = Pick<UserRepository, "listByTenant">;
