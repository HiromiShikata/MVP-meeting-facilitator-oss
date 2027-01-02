import type { Interview } from "../../../entity/Interview";
import type { InterviewApplicant } from "../../../entity/InterviewApplicant";
import type { InterviewReport } from "../../../entity/InterviewReport";
import type { InterviewTranscriptLine } from "../../../entity/InterviewTranscriptLine";

export interface InterviewRepository {
	findByBookingId(bookingId: string): Promise<Interview | null>;
	findByTokenHash(tokenHash: string): Promise<Interview | null>;
	save(interview: Interview): Promise<void>;
}

export interface InterviewApplicantRepository {
	findBySlug(slug: string): Promise<InterviewApplicant | null>;
	save(applicant: InterviewApplicant): Promise<void>;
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
}
