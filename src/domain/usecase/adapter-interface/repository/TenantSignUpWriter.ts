import type { MeetingFacilitator } from "../../../entity/MeetingFacilitator";
import type { Organization } from "../../../entity/Organization";
import type { Role } from "../../../entity/Role";
import type { Tenant } from "../../../entity/Tenant";
import type { User } from "../../../entity/User";
import type { UserRoleGrant } from "../../../entity/UserRoleGrant";
import type { UserTermsDocumentVersion } from "../../../entity/UserTermsDocumentVersion";

export type TenantSignUpRecords = {
	tenant: Tenant;
	organization: Organization;
	facilitators: MeetingFacilitator[];
	ownerRole: Role;
	user: User;
	userRoleGrant: UserRoleGrant;
	agreements: UserTermsDocumentVersion[];
};

export interface TenantSignUpWriter {
	write(records: TenantSignUpRecords): Promise<void>;
	remove(tenantId: string, userId: string): Promise<void>;
}
