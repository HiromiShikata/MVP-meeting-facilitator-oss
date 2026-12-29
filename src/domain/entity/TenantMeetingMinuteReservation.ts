export type TenantMeetingMinuteReservation = {
	tenantId: string;
	periodStartIso: string;
	meetingId: string;
	reservedMinutes: number;
	expiresAtIso: string;
};
