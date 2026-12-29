import type { Clock } from "./adapter-interface/repository";
import type { TermsDocumentVersionRepository } from "./adapter-interface/repository/TermsDocumentVersionRepository";
import type { UserTermsDocumentVersionRepository } from "./adapter-interface/repository/UserTermsDocumentVersionRepository";
import { TermsAgreementIdsMatch } from "./TermsAgreementIdsMatch";
import { TermsCurrentVersionsFind } from "./TermsCurrentVersionsFind";

export async function UserTermsDocumentVersionCreate(
	deps: {
		termsDocumentVersions: TermsDocumentVersionRepository;
		userTermsDocumentVersions: UserTermsDocumentVersionRepository;
		clock: Clock;
	},
	input: { userId: string; termsDocumentVersionIds: string[] },
) {
	const nowIso = deps.clock.nowIso();
	const currentVersions = await TermsCurrentVersionsFind(
		deps.termsDocumentVersions,
		nowIso,
	);
	if (
		!currentVersions ||
		!TermsAgreementIdsMatch(currentVersions, input.termsDocumentVersionIds)
	)
		return { ok: false as const, reason: "termsNotAgreed" as const };
	for (const version of currentVersions)
		await deps.userTermsDocumentVersions.save({
			userId: input.userId,
			termsDocumentVersionId: version.id,
			agreedAtIso: nowIso,
		});
	return { ok: true as const };
}
