import type { TenantSignOnRequest } from "../../../entity/TenantSignOnRequest";

export interface TenantSignOnRequestRepository {
	save(request: TenantSignOnRequest): Promise<void>;
	findByStateHash(stateHash: string): Promise<TenantSignOnRequest | null>;
	markUsed(stateHash: string, usedAtIso: string): Promise<boolean>;
}
