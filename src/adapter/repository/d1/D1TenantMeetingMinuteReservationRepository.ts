import type { TenantMeetingMinuteReservation } from "../../../domain/entity/TenantMeetingMinuteReservation";
import type { TenantMeetingMinuteReservationRepository } from "../../../domain/usecase/adapter-interface/repository/TenantMeetingMinuteReservationRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	tenant_id: string;
	period_start_iso: string;
	meeting_id: string;
	reserved_minutes: number;
	expires_at_iso: string;
};

export class D1TenantMeetingMinuteReservationRepository
	implements TenantMeetingMinuteReservationRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async reserve(
		reservation: TenantMeetingMinuteReservation,
		includedMinutes: number,
		nowIso: string,
	) {
		const { results } = await this.db
			.prepare(
				`INSERT INTO tenant_meeting_minute_reservations (tenant_id, period_start_iso, meeting_id, reserved_minutes, expires_at_iso)
				SELECT ?, ?, ?, ?, ?
				WHERE COALESCE((SELECT SUM(used_minutes) FROM tenant_usages WHERE tenant_id = ? AND period_start_iso = ?), 0)
					+ COALESCE((SELECT SUM(reserved_minutes) FROM tenant_meeting_minute_reservations WHERE tenant_id = ? AND period_start_iso = ? AND meeting_id <> ? AND expires_at_iso > ?), 0)
					< ?
				ON CONFLICT (tenant_id, period_start_iso, meeting_id) DO UPDATE SET reserved_minutes = excluded.reserved_minutes, expires_at_iso = excluded.expires_at_iso
				RETURNING meeting_id`,
			)
			.bind(
				reservation.tenantId,
				reservation.periodStartIso,
				reservation.meetingId,
				reservation.reservedMinutes,
				reservation.expiresAtIso,
				reservation.tenantId,
				reservation.periodStartIso,
				reservation.tenantId,
				reservation.periodStartIso,
				reservation.meetingId,
				nowIso,
				includedMinutes,
			)
			.all<{ meeting_id: string }>();
		return results.length === 1;
	}

	async release(meetingId: string) {
		await this.db
			.prepare(
				"DELETE FROM tenant_meeting_minute_reservations WHERE meeting_id = ?",
			)
			.bind(meetingId)
			.run();
	}

	async listByPeriod(tenantId: string, periodStartIso: string) {
		const { results } = await this.db
			.prepare(
				"SELECT tenant_id, period_start_iso, meeting_id, reserved_minutes, expires_at_iso FROM tenant_meeting_minute_reservations WHERE tenant_id = ? AND period_start_iso = ?",
			)
			.bind(tenantId, periodStartIso)
			.all<Row>();
		return results.map((row) => ({
			tenantId: row.tenant_id,
			periodStartIso: row.period_start_iso,
			meetingId: row.meeting_id,
			reservedMinutes: row.reserved_minutes,
			expiresAtIso: row.expires_at_iso,
		}));
	}
}
