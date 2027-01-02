export const RESERVED_TENANT_SLUGS = [
	"account",
	"admin",
	"invitations",
	"legal",
	"login",
	"password-reset",
	"privacy",
	"pricing",
	"signup",
	"terms",
	"verify-email",
] as const;
export type ReservedTenantSlug = (typeof RESERVED_TENANT_SLUGS)[number];
export const isReservedTenantSlug = (slug: string): boolean =>
	(RESERVED_TENANT_SLUGS as readonly string[]).includes(slug);
