import type { UserTermsDocumentVersion } from "../../../domain/entity/UserTermsDocumentVersion";
import type { UserTermsDocumentVersionRepository } from "../../../domain/usecase/adapter-interface/repository/UserTermsDocumentVersionRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	user_id: string;
	terms_document_version_id: string;
	agreed_at_iso: string;
};

export class D1UserTermsDocumentVersionRepository
	implements UserTermsDocumentVersionRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}
	async save(record: UserTermsDocumentVersion) {
		await this.db
			.prepare(
				"INSERT INTO user_terms_document_versions (user_id, terms_document_version_id, agreed_at_iso) VALUES (?, ?, ?) ON CONFLICT (user_id, terms_document_version_id) DO NOTHING",
			)
			.bind(record.userId, record.termsDocumentVersionId, record.agreedAtIso)
			.run();
	}
	async findByUserId(userId: string) {
		const result = await this.db
			.prepare(
				"SELECT user_id, terms_document_version_id, agreed_at_iso FROM user_terms_document_versions WHERE user_id = ? ORDER BY terms_document_version_id",
			)
			.bind(userId)
			.all<Row>();
		return result.results.map((row) => ({
			userId: row.user_id,
			termsDocumentVersionId: row.terms_document_version_id,
			agreedAtIso: row.agreed_at_iso,
		}));
	}
}
