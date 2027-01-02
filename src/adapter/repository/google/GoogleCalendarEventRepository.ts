import type { CalendarEvent } from "../../../domain/entity/CalendarEvent";
import type {
	CalendarEventReadResult,
	CalendarEventRepository,
} from "../../../domain/usecase/adapter-interface/repository/CalendarSync";
type GoogleEvent = {
	id?: string;
	status?: string;
	summary?: string;
	start?: { date?: string; dateTime?: string };
	end?: { date?: string; dateTime?: string };
	hangoutLink?: string;
	conferenceData?: {
		entryPoints?: { entryPointType?: string; uri?: string }[];
	};
	organizer?: { email?: string };
	attendees?: { email?: string; displayName?: string; resource?: boolean }[];
};
export class GoogleCalendarEventRepository implements CalendarEventRepository {
	private readonly fetch: typeof fetch;
	private readonly now: () => Date;
	constructor(
		private readonly options: {
			clientId: string;
			clientSecret: string;
			refreshToken: string;
			fetch?: typeof fetch;
			now?: () => Date;
		},
	) {
		this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
		this.now = options.now ?? (() => new Date());
	}
	private async accessToken() {
		const response = await this.fetch("https://oauth2.googleapis.com/token", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				client_id: this.options.clientId,
				client_secret: this.options.clientSecret,
				refresh_token: this.options.refreshToken,
				grant_type: "refresh_token",
			}),
		});
		if (!response.ok) {
			let code = "";
			try {
				const value = (await response.json()) as { error?: unknown };
				if (typeof value.error === "string" && /^[a-z_]+$/.test(value.error))
					code = ` ${value.error}`;
			} catch {}
			throw new Error(
				`Google token request failed: HTTP ${response.status}${code}`,
			);
		}
		return ((await response.json()) as { access_token: string }).access_token;
	}
	async listChanges(input: {
		calendarId: string;
		syncToken: string | null;
	}): Promise<CalendarEventReadResult> {
		const token = await this.accessToken();
		const events: CalendarEvent[] = [];
		let pageToken: string | null = null;
		const timeMin = input.syncToken ? null : this.now().toISOString();
		for (;;) {
			const url = new URL(
				`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(input.calendarId)}/events`,
			);
			url.searchParams.set("singleEvents", "true");
			url.searchParams.set("showDeleted", "true");
			url.searchParams.set("maxResults", "2500");
			if (input.syncToken) url.searchParams.set("syncToken", input.syncToken);
			else if (timeMin !== null) url.searchParams.set("timeMin", timeMin);
			if (pageToken) url.searchParams.set("pageToken", pageToken);
			const response = await this.fetch(url, {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (response.status === 410 && input.syncToken)
				return { kind: "syncTokenExpired" };
			if (!response.ok)
				throw new Error(
					`Google calendar request failed: HTTP ${response.status}`,
				);
			const body = (await response.json()) as {
				items?: GoogleEvent[];
				nextPageToken?: string;
				nextSyncToken?: string;
			};
			for (const item of body.items ?? []) events.push(this.map(item));
			pageToken = body.nextPageToken ?? null;
			if (!pageToken) {
				if (!body.nextSyncToken)
					throw new Error("Google calendar response missing next sync token");
				return { kind: "read", events, nextSyncToken: body.nextSyncToken };
			}
		}
	}
	private map(item: GoogleEvent): CalendarEvent {
		const allDay = Boolean(item.start?.date && !item.start?.dateTime);
		const meetUrl =
			item.hangoutLink ??
			item.conferenceData?.entryPoints?.find((e) => {
				try {
					return (
						e.entryPointType === "video" &&
						new URL(e.uri ?? "").hostname === "meet.google.com"
					);
				} catch {
					return false;
				}
			})?.uri ??
			null;
		return {
			calendarEventId:
				item.id ??
				(() => {
					throw new Error("Google calendar event missing id");
				})(),
			cancelled: item.status === "cancelled",
			allDay,
			title: item.summary ?? null,
			startsAt: allDay ? null : (item.start?.dateTime ?? null),
			endsAt: allDay ? null : (item.end?.dateTime ?? null),
			meetUrl,
			organizerEmail: item.organizer?.email ?? null,
			attendees: (item.attendees ?? [])
				.filter(
					(
						attendee,
					): attendee is {
						email: string;
						displayName?: string;
						resource?: boolean;
					} =>
						!attendee.resource &&
						typeof attendee.email === "string" &&
						attendee.email.length > 0,
				)
				.map((attendee) => ({
					email: attendee.email,
					displayName: attendee.displayName ?? null,
				})),
		};
	}
}
