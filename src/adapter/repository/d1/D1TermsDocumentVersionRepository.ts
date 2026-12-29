import type { TermsDocumentKind } from "../../../domain/entity/TermsDocument";
import type { TermsDocumentVersion } from "../../../domain/entity/TermsDocumentVersion";
import type { TermsDocumentVersionRepository } from "../../../domain/usecase/adapter-interface/repository/TermsDocumentVersionRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	id: string;
	kind: TermsDocumentKind;
	markdown_body: string;
	effective_from_iso: string;
};

const map = (row: Row): TermsDocumentVersion => ({
	id: row.id,
	kind: row.kind,
	markdownBody: row.markdown_body,
	effectiveFromIso: row.effective_from_iso,
});

export class D1TermsDocumentVersionRepository
	implements TermsDocumentVersionRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}
	async findCurrent(kind: TermsDocumentKind, nowIso: string) {
		const row = await this.db
			.prepare(
				"SELECT id, kind, markdown_body, effective_from_iso FROM terms_document_versions WHERE kind = ? AND effective_from_iso <= ? ORDER BY effective_from_iso DESC LIMIT 1",
			)
			.bind(kind, nowIso)
			.first<Row>();
		return row ? map(row) : null;
	}
	async save(version: TermsDocumentVersion) {
		await this.db
			.prepare(
				"INSERT INTO terms_document_versions (id, kind, markdown_body, effective_from_iso) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, markdown_body = excluded.markdown_body, effective_from_iso = excluded.effective_from_iso",
			)
			.bind(
				version.id,
				version.kind,
				version.markdownBody,
				version.effectiveFromIso,
			)
			.run();
	}
}
