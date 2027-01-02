export type InterviewStatus = "scheduled" | "inProgress" | "finished";

export type InterviewEndReason =
	| "completed"
	| "timeLimit"
	| "costLimit"
	| "disconnected"
	| "transcriptRefused";

export type Interview = {
	bookingId: string;
	applicantSlug: string;
	startsAtIso: string;
	tokenHash: string;
	status: InterviewStatus;
	endReason: InterviewEndReason | null;
	deviceClaimHash: string | null;
	transcriptRefusedAt: string | null;
	humanInterviewStartsAtIso: string | null;
};

export type InterviewWindowState = "beforeOpen" | "open" | "closed";

export const INTERVIEW_OPEN_BEFORE_MINUTES = 10;
export const INTERVIEW_OPEN_AFTER_MINUTES = 40;

const MILLISECONDS_PER_MINUTE = 60_000;
const UTC_INSTANT_PATTERN =
	/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export function isUtcInstant(value: string): boolean {
	if (!UTC_INSTANT_PATTERN.test(value)) return false;
	const parsed = Date.parse(value);
	if (Number.isNaN(parsed)) return false;
	return new Date(parsed).toISOString().slice(0, 10) === value.slice(0, 10);
}

export function interviewWindowState(
	startsAtIso: string,
	nowIso: string,
): InterviewWindowState {
	const startsAt = Date.parse(startsAtIso);
	const now = Date.parse(nowIso);
	if (now < startsAt - INTERVIEW_OPEN_BEFORE_MINUTES * MILLISECONDS_PER_MINUTE)
		return "beforeOpen";
	if (now > startsAt + INTERVIEW_OPEN_AFTER_MINUTES * MILLISECONDS_PER_MINUTE)
		return "closed";
	return "open";
}
