import type { Interview } from "../../../domain/entity/Interview";
import type { InterviewRepository } from "../../../domain/usecase/adapter-interface/repository/InterviewRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
import { d1ChangeCount } from "./d1ChangeCount";

type Row = {
	booking_id: string;
	applicant_slug: string;
	starts_at_iso: string;
	token_hash: string;
	status: Interview["status"];
	end_reason: Interview["endReason"];
	device_claim_hash: string | null;
	transcript_refused_at_iso: string | null;
	human_interview_starts_at_iso: string | null;
};

const COLUMNS =
	"booking_id,applicant_slug,starts_at_iso,token_hash,status,end_reason,device_claim_hash,transcript_refused_at_iso,human_interview_starts_at_iso";

const mapInterview = (row: Row): Interview => ({
	bookingId: row.booking_id,
	applicantSlug: row.applicant_slug,
	startsAtIso: row.starts_at_iso,
	tokenHash: row.token_hash,
	status: row.status,
	endReason: row.end_reason,
	deviceClaimHash: row.device_claim_hash,
	transcriptRefusedAt: row.transcript_refused_at_iso,
	humanInterviewStartsAtIso: row.human_interview_starts_at_iso,
});

export class D1InterviewRepository implements InterviewRepository {
	constructor(private readonly database: D1RepositoryDatabase) {}

	async findByBookingId(bookingId: string) {
		const row = await this.database
			.prepare(`SELECT ${COLUMNS} FROM interviews WHERE booking_id = ?`)
			.bind(bookingId)
			.first<Row>();
		return row ? mapInterview(row) : null;
	}

	async findByTokenHash(tokenHash: string) {
		const row = await this.database
			.prepare(`SELECT ${COLUMNS} FROM interviews WHERE token_hash = ?`)
			.bind(tokenHash)
			.first<Row>();
		return row ? mapInterview(row) : null;
	}

	async save(interview: Interview) {
		await this.database
			.prepare(
				`INSERT INTO interviews (${COLUMNS}) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(booking_id) DO UPDATE SET applicant_slug=excluded.applicant_slug,starts_at_iso=excluded.starts_at_iso,token_hash=excluded.token_hash,status=excluded.status,end_reason=excluded.end_reason,device_claim_hash=excluded.device_claim_hash,transcript_refused_at_iso=excluded.transcript_refused_at_iso,human_interview_starts_at_iso=excluded.human_interview_starts_at_iso`,
			)
			.bind(
				interview.bookingId,
				interview.applicantSlug,
				interview.startsAtIso,
				interview.tokenHash,
				interview.status,
				interview.endReason,
				interview.deviceClaimHash,
				interview.transcriptRefusedAt,
				interview.humanInterviewStartsAtIso,
			)
			.run();
	}

	async claimDevice(bookingId: string, deviceClaimHash: string) {
		const result = await this.database
			.prepare(
				"UPDATE interviews SET device_claim_hash = ?, status = 'inProgress' WHERE booking_id = ? AND device_claim_hash IS NULL",
			)
			.bind(deviceClaimHash, bookingId)
			.run();
		return d1ChangeCount(result) === 1;
	}
}
