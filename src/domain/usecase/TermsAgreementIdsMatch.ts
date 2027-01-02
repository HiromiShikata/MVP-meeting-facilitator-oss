import type { TermsDocumentVersion } from "../entity/TermsDocumentVersion";
export function TermsAgreementIdsMatch(
	currentVersions: TermsDocumentVersion[],
	agreedVersionIds: string[],
): boolean {
	return (
		agreedVersionIds.length === currentVersions.length &&
		new Set(agreedVersionIds).size === agreedVersionIds.length &&
		currentVersions.every((version) => agreedVersionIds.includes(version.id))
	);
}
