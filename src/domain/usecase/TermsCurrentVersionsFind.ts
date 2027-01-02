import { TERMS_DOCUMENT_KINDS } from "../entity/TermsDocument";
import type { TermsDocumentVersion } from "../entity/TermsDocumentVersion";
import type { TermsDocumentVersionRepository } from "./adapter-interface/repository/TermsDocumentVersionRepository";

export async function TermsCurrentVersionsFind(
	termsDocumentVersions: TermsDocumentVersionRepository,
	nowIso: string,
): Promise<TermsDocumentVersion[] | null> {
	const versions: TermsDocumentVersion[] = [];
	for (const kind of TERMS_DOCUMENT_KINDS) {
		const version = await termsDocumentVersions.findCurrent(kind, nowIso);
		if (!version) return null;
		versions.push(version);
	}
	return versions;
}
