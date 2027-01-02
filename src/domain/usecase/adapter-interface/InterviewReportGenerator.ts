import type { InterviewTranscriptLine } from "../../entity/InterviewTranscriptLine";

export type InterviewReportFields = {
	requestedWork: string;
	volume: string;
	currentProcess: string;
	difficulty: string;
	nextStep: string;
	openQuestions: string;
};

export interface InterviewReportGenerator {
	generate(lines: InterviewTranscriptLine[]): Promise<InterviewReportFields>;
}
