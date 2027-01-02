export type InterviewReport = {
	bookingId: string;
	refused: boolean;
	to: string;
	subject: string;
	bodyText: string;
	mailedAtIso: string | null;
};
