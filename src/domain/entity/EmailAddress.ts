const EMAIL_ADDRESS_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isEmailAddressFormat = (value: string): boolean =>
	EMAIL_ADDRESS_FORMAT.test(value);

export const normalizeEmailAddress = (value: string): string =>
	value.trim().toLowerCase();

export const assertOneAccountPerTenant = (
	accounts: readonly { tenantId: string }[],
): void => {
	const tenantIds = accounts.map((account) => account.tenantId);
	if (new Set(tenantIds).size !== tenantIds.length)
		throw new Error("ambiguousUserEmail");
};
