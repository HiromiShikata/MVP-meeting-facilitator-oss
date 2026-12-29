import type { UserTermsDocumentVersion } from "../../../entity/UserTermsDocumentVersion";
export interface UserTermsDocumentVersionRepository {
	save(record: UserTermsDocumentVersion): Promise<void>;
	findByUserId(userId: string): Promise<UserTermsDocumentVersion[]>;
}
