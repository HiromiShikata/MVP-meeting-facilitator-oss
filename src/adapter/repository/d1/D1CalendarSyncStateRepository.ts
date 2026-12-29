import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import type { CalendarSyncStateRepository } from "../../../domain/usecase/adapter-interface/repository/CalendarSync";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
export class D1CalendarSyncStateRepository
	implements CalendarSyncStateRepository
{
	constructor(
		private readonly db: D1RepositoryDatabase,
		private readonly clock: Clock,
	) {}
	async findSyncToken(calendarId: string) {
		const row = await this.db
			.prepare(
				"SELECT sync_token FROM calendar_sync_state WHERE calendar_id = ?",
			)
			.bind(calendarId)
			.first<{ sync_token: string }>();
		return row?.sync_token ?? null;
	}
	async saveSyncToken(calendarId: string, syncToken: string) {
		await this.db
			.prepare(
				"INSERT INTO calendar_sync_state (calendar_id,sync_token,updated_at) VALUES (?,?,?) ON CONFLICT(calendar_id) DO UPDATE SET sync_token=excluded.sync_token,updated_at=excluded.updated_at",
			)
			.bind(calendarId, syncToken, this.clock.nowIso())
			.run();
	}
	async deleteSyncToken(calendarId: string) {
		await this.db
			.prepare("DELETE FROM calendar_sync_state WHERE calendar_id = ?")
			.bind(calendarId)
			.run();
	}
}
