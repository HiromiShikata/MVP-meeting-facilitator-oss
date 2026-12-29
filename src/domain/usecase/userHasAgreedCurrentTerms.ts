import type { TermsDocumentVersionRepository } from "./adapter-interface/repository/TermsDocumentVersionRepository";
import type { UserTermsDocumentVersionRepository } from "./adapter-interface/repository/UserTermsDocumentVersionRepository";
import { TermsCurrentVersionsFind } from "./TermsCurrentVersionsFind";

export async function userHasAgreedCurrentTerms(
	deps: {
		termsDocumentVersions: TermsDocumentVersionRepository;
		userTermsDocumentVersions: UserTermsDocumentVersionRepository;
	},
	userId: string,
	nowIso: string,
): Promise<boolean> {
	const currentVersions = await TermsCurrentVersionsFind(
		deps.termsDocumentVersions,
		nowIso,
	);
	if (!currentVersions) return false;
	const agreements = await deps.userTermsDocumentVersions.findByUserId(userId);
	return currentVersions.every((version) =>
		agreements.some(
			(agreement) => agreement.termsDocumentVersionId === version.id,
		),
	);
}
