import type { InterviewReport } from "../../../domain/entity/InterviewReport";
import type { InterviewReportRepository } from "../../../domain/usecase/adapter-interface/repository/InterviewRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
import { d1ChangeCount } from "./d1ChangeCount";

type Row = {
	booking_id: string;
	refused: number;
	to_address: string;
	subject: string;
	body_text: string;
	mailed_at_iso: string | null;
};

const COLUMNS = "booking_id,refused,to_address,subject,body_text,mailed_at_iso";

const mapReport = (row: Row): InterviewReport => ({
	bookingId: row.booking_id,
	refused: row.refused === 1,
	to: row.to_address,
	subject: row.subject,
	bodyText: row.body_text,
	mailedAtIso: row.mailed_at_iso,
});

export class D1InterviewReportRepository implements InterviewReportRepository {
	constructor(private readonly database: D1RepositoryDatabase) {}

	async save(report: InterviewReport) {
		// mailed_at_iso is kept once set, so a re-save never un-sends a report.
		await this.database
			.prepare(
				`INSERT INTO interview_reports (${COLUMNS}) VALUES (?,?,?,?,?,?) ON CONFLICT(booking_id) DO UPDATE SET refused=excluded.refused,to_address=excluded.to_address,subject=excluded.subject,body_text=excluded.body_text,mailed_at_iso=COALESCE(interview_reports.mailed_at_iso, excluded.mailed_at_iso)`,
			)
			.bind(
				report.bookingId,
				report.refused ? 1 : 0,
				report.to,
				report.subject,
				report.bodyText,
				report.mailedAtIso,
			)
			.run();
	}

	async findByBookingId(bookingId: string) {
		const row = await this.database
			.prepare(`SELECT ${COLUMNS} FROM interview_reports WHERE booking_id = ?`)
			.bind(bookingId)
			.first<Row>();
		return row ? mapReport(row) : null;
	}

	async listUnsent() {
		const result = await this.database
			.prepare(
				`SELECT ${COLUMNS} FROM interview_reports WHERE mailed_at_iso IS NULL ORDER BY booking_id`,
			)
			.bind()
			.all<Row>();
		return result.results.map(mapReport);
	}

	async markSent(bookingId: string, mailedAtIso: string) {
		const result = await this.database
			.prepare(
				"UPDATE interview_reports SET mailed_at_iso = ? WHERE booking_id = ? AND mailed_at_iso IS NULL",
			)
			.bind(mailedAtIso, bookingId)
			.run();
		return d1ChangeCount(result) === 1;
	}
}
