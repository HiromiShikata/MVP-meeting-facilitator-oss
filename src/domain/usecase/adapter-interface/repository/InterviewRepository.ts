import type { Interview } from "../../../entity/Interview";
import type { InterviewApplicant } from "../../../entity/InterviewApplicant";
import type { InterviewConnection } from "../../../entity/InterviewConnection";
import type { InterviewReport } from "../../../entity/InterviewReport";
import type { InterviewTranscriptLine } from "../../../entity/InterviewTranscriptLine";

export interface InterviewRepository {
	findByBookingId(bookingId: string): Promise<Interview | null>;
	findByTokenHash(tokenHash: string): Promise<Interview | null>;
	save(interview: Interview): Promise<void>;
	/**
	 * Atomically sets the device claim when no device holds the interview yet.
	 * Returns true only for the call that set the claim.
	 */
	claimDevice(bookingId: string, deviceClaimHash: string): Promise<boolean>;
}

export interface InterviewApplicantRepository {
	findBySlug(slug: string): Promise<InterviewApplicant | null>;
	save(applicant: InterviewApplicant): Promise<void>;
}

export interface InterviewConnectionRepository {
	save(connection: InterviewConnection): Promise<void>;
	listByBookingId(bookingId: string): Promise<InterviewConnection[]>;
}

export interface InterviewTranscriptRepository {
	append(bookingId: string, lines: InterviewTranscriptLine[]): Promise<void>;
	listByBookingId(bookingId: string): Promise<InterviewTranscriptLine[]>;
	deleteByBookingId(bookingId: string): Promise<void>;
}

export interface InterviewReportRepository {
	save(report: InterviewReport): Promise<void>;
	findByBookingId(bookingId: string): Promise<InterviewReport | null>;
	listUnsent(): Promise<InterviewReport[]>;
	/**
	 * Atomically records the sent time when the report is not sent yet.
	 * Returns true only for the call that recorded it.
	 */
	markSent(bookingId: string, mailedAtIso: string): Promise<boolean>;
}
