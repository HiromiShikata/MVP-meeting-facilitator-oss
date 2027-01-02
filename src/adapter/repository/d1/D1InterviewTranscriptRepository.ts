import type { InterviewTranscriptLine } from "../../../domain/entity/InterviewTranscriptLine";
import type { InterviewTranscriptRepository } from "../../../domain/usecase/adapter-interface/repository/InterviewRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	booking_id: string;
	sequence: number;
	speaker: InterviewTranscriptLine["speaker"];
	text: string;
	spoken_at_iso: string;
};

const mapLine = (row: Row): InterviewTranscriptLine => ({
	bookingId: row.booking_id,
	sequence: row.sequence,
	speaker: row.speaker,
	text: row.text,
	spokenAtIso: row.spoken_at_iso,
});

export class D1InterviewTranscriptRepository
	implements InterviewTranscriptRepository
{
	constructor(private readonly database: D1RepositoryDatabase) {}

	async append(bookingId: string, lines: InterviewTranscriptLine[]) {
		for (const line of lines) {
			await this.database
				.prepare(
					"INSERT INTO interview_transcript_lines (booking_id,sequence,speaker,text,spoken_at_iso) VALUES (?,?,?,?,?)",
				)
				.bind(
					bookingId,
					line.sequence,
					line.speaker,
					line.text,
					line.spokenAtIso,
				)
				.run();
		}
	}

	async listByBookingId(bookingId: string) {
		const result = await this.database
			.prepare(
				"SELECT booking_id,sequence,speaker,text,spoken_at_iso FROM interview_transcript_lines WHERE booking_id = ? ORDER BY sequence",
			)
			.bind(bookingId)
			.all<Row>();
		return result.results.map(mapLine);
	}

	async deleteByBookingId(bookingId: string) {
		await this.database
			.prepare("DELETE FROM interview_transcript_lines WHERE booking_id = ?")
			.bind(bookingId)
			.run();
	}
}
