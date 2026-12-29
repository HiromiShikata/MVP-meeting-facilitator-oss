export interface UsedSamlAssertionRepository {
	markUsed(input: {
		tenantId: string;
		assertionId: string;
		usedAtIso: string;
		notOnOrAfterIso: string;
	}): Promise<boolean>;
}
