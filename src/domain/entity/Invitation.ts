export type Invitation = {
	tokenHash: string;
	tenantId: string;
	email: string;
	roleIds: string[];
	expiresAtIso: string;
	acceptedAtIso: string | null;
};

export function createInvitationToken(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	let value = "";
	for (const byte of bytes) value += String.fromCharCode(byte);
	return btoa(value)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/g, "");
}

export function isInvitationExpired(
	expiresAtIso: string,
	nowIso: string,
): boolean {
	return Date.parse(nowIso) > Date.parse(expiresAtIso);
}
