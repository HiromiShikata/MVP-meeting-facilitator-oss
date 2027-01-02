export type InterviewConnection = {
	bookingId: string;
	liveSessionId: string;
	connectedAtIso: string;
	disconnectedAtIso: string | null;
	connectedSeconds: number;
};
