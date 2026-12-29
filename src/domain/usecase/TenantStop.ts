import type { TenantRepository } from "./adapter-interface/repository";
export async function TenantStop(
	deps: { tenants: TenantRepository },
	input: { tenantId: string },
) {
	const tenants = await deps.tenants.list();
	const tenant = tenants.find((candidate) => candidate.id === input.tenantId);
	if (!tenant) return { ok: false as const, reason: "tenantNotFound" as const };
	tenant.status = "stopped";
	await deps.tenants.save(tenant);
	return { ok: true as const };
}
