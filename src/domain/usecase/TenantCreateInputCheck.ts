import { isReservedTenantSlug } from "../entity/ReservedTenantSlug";
import type { TenantRepository } from "./adapter-interface/repository";
export async function TenantCreateInputCheck(
	tenants: TenantRepository,
	input: { slug: string; companyName: string },
) {
	if (!/^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/.test(input.slug))
		return { ok: false as const, reason: "slugInvalid" as const };
	if (isReservedTenantSlug(input.slug))
		return { ok: false as const, reason: "slugReserved" as const };
	if (await tenants.findBySlug(input.slug))
		return { ok: false as const, reason: "slugDuplicated" as const };
	if (!input.companyName)
		return { ok: false as const, reason: "companyNameEmpty" as const };
	return { ok: true as const };
}
