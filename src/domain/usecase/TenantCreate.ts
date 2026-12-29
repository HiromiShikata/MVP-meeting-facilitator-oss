import { PERMISSION_KEYS } from "../entity/Permission";
import type {
	RoleRepository,
	TenantRepository,
	Clock,
	OrganizationRepository,
	MeetingFacilitatorRepository,
} from "./adapter-interface/repository";
import { TenantCreateInputCheck } from "./TenantCreateInputCheck";
import { TenantDefaultFacilitatorsBuild } from "./TenantDefaultFacilitatorsBuild";
export async function TenantCreate(
	deps: {
		tenants: TenantRepository;
		roles: RoleRepository;
		clock: Clock;
		newTenantId: () => string;
		organizations?: OrganizationRepository;
		facilitators?: MeetingFacilitatorRepository;
		botAddress?: string;
	},
	input: {
		slug: string;
		companyName: string;
		ownerEmail?: string;
		botAddress?: string;
		facilitatorTone?: "neutral";
	},
) {
	const check = await TenantCreateInputCheck(deps.tenants, input);
	if (!check.ok) return check;
	const botAddress = input.botAddress ?? deps.botAddress;
	const tenantId = deps.newTenantId();
	const facilitators = deps.facilitators
		? TenantDefaultFacilitatorsBuild({
				tenantId,
				slug: input.slug,
				companyName: input.companyName,
				botAddress,
				neutral: input.facilitatorTone === "neutral",
			})
		: [];
	await deps.tenants.save({
		id: tenantId,
		slug: input.slug,
		companyName: input.companyName,
		mailDomain: input.ownerEmail?.split("@")[1]?.toLowerCase() ?? null,
		retentionDays: null,
		status: "active",
	});
	await deps.roles.save({
		id: `role-owner-${tenantId}`,
		tenantId,
		name: "Owner",
		fixed: "owner",
		permissions: [...PERMISSION_KEYS],
	});
	if (deps.organizations)
		await deps.organizations.replaceAllByTenant(tenantId, [
			{
				id: `organization-root-${tenantId}`,
				tenantId,
				name: input.companyName,
				parentId: null,
			},
		]);
	if (deps.facilitators)
		for (const facilitator of facilitators)
			await deps.facilitators.save(facilitator);
	return { ok: true as const, tenantId };
}
