import type { Interview } from "../../entity/Interview";
import type { InterviewApplicant } from "../../entity/InterviewApplicant";
import type { InterviewConnection } from "../../entity/InterviewConnection";
import type { InterviewReport } from "../../entity/InterviewReport";
import type { InterviewTranscriptLine } from "../../entity/InterviewTranscriptLine";
import type {
	InterviewApplicantRepository,
	InterviewConnectionRepository,
	InterviewReportRepository,
	InterviewRepository,
	InterviewTranscriptRepository,
} from "../adapter-interface/repository/InterviewRepository";
import type {
	InterviewReportGenerator,
	InterviewReportFields,
} from "../adapter-interface/InterviewReportGenerator";
import type { InterviewTokenCrypto } from "../adapter-interface/InterviewTokenCrypto";
import type { MailSender } from "../adapter-interface/MailSender";

export class InMemoryInterviewRepository implements InterviewRepository {
	readonly rows = new Map<string, Interview>();
	async findByBookingId(bookingId: string) {
		return this.rows.get(bookingId) ?? null;
	}
	async findByTokenHash(tokenHash: string) {
		return (
			[...this.rows.values()].find((row) => row.tokenHash === tokenHash) ?? null
		);
	}
	async save(interview: Interview) {
		this.rows.set(interview.bookingId, { ...interview });
	}
	async claimDevice(bookingId: string, deviceClaimHash: string) {
		const row = this.rows.get(bookingId);
		if (!row || row.deviceClaimHash !== null) return false;
		this.rows.set(bookingId, {
			...row,
			deviceClaimHash,
			status: "inProgress",
		});
		return true;
	}
}

export class InMemoryInterviewConnectionRepository
	implements InterviewConnectionRepository
{
	readonly rows: InterviewConnection[] = [];
	async save(connection: InterviewConnection) {
		const index = this.rows.findIndex(
			(row) =>
				row.bookingId === connection.bookingId &&
				row.liveSessionId === connection.liveSessionId,
		);
		if (index === -1) this.rows.push({ ...connection });
		else this.rows[index] = { ...connection };
	}
	async listByBookingId(bookingId: string) {
		return this.rows
			.filter((row) => row.bookingId === bookingId)
			.map((row) => ({ ...row }));
	}
}

export class InMemoryInterviewApplicantRepository
	implements InterviewApplicantRepository
{
	readonly rows = new Map<string, InterviewApplicant>();
	async findBySlug(slug: string) {
		return this.rows.get(slug) ?? null;
	}
	async save(applicant: InterviewApplicant) {
		this.rows.set(applicant.slug, { ...applicant });
	}
}

export class InMemoryInterviewTranscriptRepository
	implements InterviewTranscriptRepository
{
	readonly rows = new Map<string, InterviewTranscriptLine[]>();
	async append(bookingId: string, lines: InterviewTranscriptLine[]) {
		this.rows.set(bookingId, [...(this.rows.get(bookingId) ?? []), ...lines]);
	}
	async listByBookingId(bookingId: string) {
		return [...(this.rows.get(bookingId) ?? [])];
	}
	async deleteByBookingId(bookingId: string) {
		this.rows.delete(bookingId);
	}
}

export class InMemoryInterviewReportRepository
	implements InterviewReportRepository
{
	readonly rows = new Map<string, InterviewReport>();
	async save(report: InterviewReport) {
		this.rows.set(report.bookingId, { ...report });
	}
	async findByBookingId(bookingId: string) {
		return this.rows.get(bookingId) ?? null;
	}
	async listUnsent() {
		return [...this.rows.values()].filter((row) => row.mailedAtIso === null);
	}
	async markSent(bookingId: string, mailedAtIso: string) {
		const row = this.rows.get(bookingId);
		if (!row || row.mailedAtIso !== null) return false;
		this.rows.set(bookingId, { ...row, mailedAtIso });
		return true;
	}
}

export const fakeHashOf = (value: string) =>
	`digest:${[...value].reverse().join("")}`;

export class FakeInterviewTokenCrypto implements InterviewTokenCrypto {
	async signBookingId(bookingId: string) {
		return `sig-${bookingId}`;
	}
	async hash(value: string) {
		return fakeHashOf(value);
	}
}

export class RecordingMailSender implements MailSender {
	readonly sent: { to: string; subject: string; text: string }[] = [];
	failNext = false;
	async send(message: { to: string; subject: string; text: string }) {
		if (this.failNext) {
			this.failNext = false;
			throw new Error("mail provider unavailable");
		}
		this.sent.push(message);
	}
}

export class FakeInterviewReportGenerator implements InterviewReportGenerator {
	readonly calls: InterviewTranscriptLine[][] = [];
	async generate(
		lines: InterviewTranscriptLine[],
	): Promise<InterviewReportFields> {
		this.calls.push(lines);
		return {
			requestedWork: "経理の月次締め",
			volume: "月 40 件",
			currentProcess: "紙の台帳",
			difficulty: "締め日の集中",
			nextStep: "担当と録音の手順を決める",
			openQuestions: "なし",
		};
	}
}

export class FixedInterviewClock {
	constructor(private nowIsoValue: string) {}
	nowIso() {
		return this.nowIsoValue;
	}
	set(nowIsoValue: string) {
		this.nowIsoValue = nowIsoValue;
	}
}
