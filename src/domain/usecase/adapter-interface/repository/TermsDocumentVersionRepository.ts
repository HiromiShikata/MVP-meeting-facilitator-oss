import type { TermsDocumentKind } from "../../../entity/TermsDocument";
import type { TermsDocumentVersion } from "../../../entity/TermsDocumentVersion";
export interface TermsDocumentVersionRepository {
	findCurrent(
		kind: TermsDocumentKind,
		nowIso: string,
	): Promise<TermsDocumentVersion | null>;
	save(version: TermsDocumentVersion): Promise<void>;
}
