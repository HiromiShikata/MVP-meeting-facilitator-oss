import type { InterviewConnection } from "../../../domain/entity/InterviewConnection";
import type { InterviewConnectionRepository } from "../../../domain/usecase/adapter-interface/repository/InterviewRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	booking_id: string;
	live_session_id: string;
	connected_at_iso: string;
	disconnected_at_iso: string | null;
	connected_seconds: number;
};

const mapConnection = (row: Row): InterviewConnection => ({
	bookingId: row.booking_id,
	liveSessionId: row.live_session_id,
	connectedAtIso: row.connected_at_iso,
	disconnectedAtIso: row.disconnected_at_iso,
	connectedSeconds: row.connected_seconds,
});

export class D1InterviewConnectionRepository
	implements InterviewConnectionRepository
{
	constructor(private readonly database: D1RepositoryDatabase) {}

	async save(connection: InterviewConnection) {
		await this.database
			.prepare(
				"INSERT INTO interview_connections (booking_id,live_session_id,connected_at_iso,disconnected_at_iso,connected_seconds) VALUES (?,?,?,?,?) ON CONFLICT(booking_id,live_session_id) DO UPDATE SET connected_at_iso=excluded.connected_at_iso,disconnected_at_iso=excluded.disconnected_at_iso,connected_seconds=excluded.connected_seconds",
			)
			.bind(
				connection.bookingId,
				connection.liveSessionId,
				connection.connectedAtIso,
				connection.disconnectedAtIso,
				connection.connectedSeconds,
			)
			.run();
	}

	async listByBookingId(bookingId: string) {
		const result = await this.database
			.prepare(
				"SELECT booking_id,live_session_id,connected_at_iso,disconnected_at_iso,connected_seconds FROM interview_connections WHERE booking_id = ? ORDER BY connected_at_iso",
			)
			.bind(bookingId)
			.all<Row>();
		return result.results.map(mapConnection);
	}
}
