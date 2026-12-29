export type AuditLogPeriod = "7d" | "30d" | "90d";

const PERIOD_DAYS: Record<AuditLogPeriod, number> = {
	"7d": 7,
	"30d": 30,
	"90d": 90,
};

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export function auditLogPeriodStartIso(input: {
	period: AuditLogPeriod;
	nowIso: string;
}): string {
	const nowMs = Date.parse(input.nowIso);
	return new Date(
		nowMs - PERIOD_DAYS[input.period] * MILLISECONDS_PER_DAY,
	).toISOString();
}
