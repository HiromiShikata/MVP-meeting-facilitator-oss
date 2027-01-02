import type {
	InterviewReportRepository,
	InterviewRepository,
	InterviewTranscriptRepository,
} from "./adapter-interface/repository/InterviewRepository";
import type { InterviewReportGenerator } from "./adapter-interface/InterviewReportGenerator";
import type { MailSender } from "./adapter-interface/MailSender";
import type { InterviewTranscriptLine } from "../entity/InterviewTranscriptLine";
import type { InterviewReport } from "../entity/InterviewReport";

export type InterviewReportSendResult =
	| { ok: true; status: "sent" }
	| { ok: false; reason: "notFound" | "mailFailed" };

const SPEAKER_LABEL: Record<InterviewTranscriptLine["speaker"], string> = {
	visitor: "来場者",
	applicant: "AI社員",
};

export class InterviewReportSend {
	constructor(
		private readonly deps: {
			interviews: InterviewRepository;
			transcripts: InterviewTranscriptRepository;
			reports: InterviewReportRepository;
			generator: InterviewReportGenerator;
			mail: MailSender;
			recipientAddress: string;
			clock: { nowIso(): string };
		},
	) {}

	async run(input: { bookingId: string }): Promise<InterviewReportSendResult> {
		const interview = await this.deps.interviews.findByBookingId(
			input.bookingId,
		);
		if (!interview) return { ok: false, reason: "notFound" };
		const nextPromise =
			interview.humanInterviewStartsAtIso !== null
				? `人と話す面接: ${interview.humanInterviewStartsAtIso}`
				: "担当が確認して、メールでお返事します。";
		const refused = interview.transcriptRefusedAt !== null;
		const subject = refused ? "面接の記録について" : "面接の要点";
		const bodyText = refused
			? `ご希望により、会話の記録は残しません。\n次のお約束: ${nextPromise}`
			: await this.composeReportBody(input.bookingId, nextPromise);
		const report: InterviewReport = {
			bookingId: input.bookingId,
			refused,
			to: this.deps.recipientAddress,
			subject,
			bodyText,
			mailedAtIso: null,
		};
		await this.deps.reports.save(report);
		try {
			await this.deps.mail.send({
				to: report.to,
				subject: report.subject,
				text: report.bodyText,
			});
		} catch {
			return { ok: false, reason: "mailFailed" };
		}
		await this.deps.reports.save({
			...report,
			mailedAtIso: this.deps.clock.nowIso(),
		});
		return { ok: true, status: "sent" };
	}

	async retryUnsent(): Promise<{ sent: string[]; failed: string[] }> {
		const sent: string[] = [];
		const failed: string[] = [];
		for (const report of await this.deps.reports.listUnsent()) {
			try {
				await this.deps.mail.send({
					to: report.to,
					subject: report.subject,
					text: report.bodyText,
				});
			} catch {
				failed.push(report.bookingId);
				continue;
			}
			const marked = await this.deps.reports.markSent(
				report.bookingId,
				this.deps.clock.nowIso(),
			);
			if (marked) sent.push(report.bookingId);
		}
		return { sent, failed };
	}

	private async composeReportBody(bookingId: string, nextPromise: string) {
		const transcript = await this.deps.transcripts.listByBookingId(bookingId);
		const fields = await this.deps.generator.generate(transcript);
		const lines = transcript.map(
			(line) => `- ${SPEAKER_LABEL[line.speaker]}: ${line.text}`,
		);
		return [
			`依頼内容: ${fields.requestedWork}`,
			`量: ${fields.volume}`,
			`今の進め方: ${fields.currentProcess}`,
			`困りごと: ${fields.difficulty}`,
			`次の一歩: ${fields.nextStep}`,
			`未解決の点: ${fields.openQuestions}`,
			`次のお約束: ${nextPromise}`,
			"",
			"会話の文字",
			...lines,
		].join("\n");
	}
}
