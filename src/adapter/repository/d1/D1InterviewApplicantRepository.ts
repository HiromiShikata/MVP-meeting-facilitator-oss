import type { InterviewApplicant } from "../../../domain/entity/InterviewApplicant";
import type { InterviewApplicantRepository } from "../../../domain/usecase/adapter-interface/repository/InterviewRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	slug: string;
	name: string;
	role: string;
	photo_key: string | null;
	voice: string;
	instructions: string;
	facts: string;
};

const mapApplicant = (row: Row): InterviewApplicant => ({
	slug: row.slug,
	name: row.name,
	role: row.role,
	photoKey: row.photo_key,
	voice: row.voice,
	instructions: row.instructions,
	facts: row.facts,
});

export class D1InterviewApplicantRepository
	implements InterviewApplicantRepository
{
	constructor(private readonly database: D1RepositoryDatabase) {}

	async findBySlug(slug: string) {
		const row = await this.database
			.prepare(
				"SELECT slug,name,role,photo_key,voice,instructions,facts FROM interview_applicants WHERE slug = ?",
			)
			.bind(slug)
			.first<Row>();
		return row ? mapApplicant(row) : null;
	}

	async save(applicant: InterviewApplicant) {
		await this.database
			.prepare(
				"INSERT INTO interview_applicants (slug,name,role,photo_key,voice,instructions,facts) VALUES (?,?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET name=excluded.name,role=excluded.role,photo_key=excluded.photo_key,voice=excluded.voice,instructions=excluded.instructions,facts=excluded.facts",
			)
			.bind(
				applicant.slug,
				applicant.name,
				applicant.role,
				applicant.photoKey,
				applicant.voice,
				applicant.instructions,
				applicant.facts,
			)
			.run();
	}
}
