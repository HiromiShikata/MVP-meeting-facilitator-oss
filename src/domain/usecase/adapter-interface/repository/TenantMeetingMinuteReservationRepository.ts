import type { TenantMeetingMinuteReservation } from "../../../entity/TenantMeetingMinuteReservation";

export interface TenantMeetingMinuteReservationRepository {
	reserve(
		reservation: TenantMeetingMinuteReservation,
		includedMinutes: number,
		nowIso: string,
	): Promise<boolean>;
	release(meetingId: string): Promise<void>;
	listByPeriod(
		tenantId: string,
		periodStartIso: string,
	): Promise<TenantMeetingMinuteReservation[]>;
}
