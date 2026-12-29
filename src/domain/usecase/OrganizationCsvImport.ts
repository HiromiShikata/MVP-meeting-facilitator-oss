import { parseOrganizationCsv } from "../entity/OrganizationCsvRow";
import type { OrganizationRepository } from "./adapter-interface/repository";
export async function OrganizationCsvImport(
	deps: { organizations: OrganizationRepository },
	input: { tenantId: string; csvText: string },
) {
	const existing = await deps.organizations.listByTenant(input.tenantId);
	const parsed = parseOrganizationCsv(
		input.csvText,
		new Set(existing.map((organization) => organization.name)),
	);
	if (!parsed.ok) return parsed;
	const idByName = new Map(
		existing.map((organization) => [organization.name, organization.id]),
	);
	for (const row of parsed.rows)
		if (!idByName.has(row.name)) idByName.set(row.name, crypto.randomUUID());
	const imported = parsed.rows.map((row) => ({
		id: idByName.get(row.name) as string,
		tenantId: input.tenantId,
		name: row.name,
		parentId: row.parentName ? (idByName.get(row.parentName) ?? null) : null,
	}));
	const importedNames = new Set(parsed.rows.map((row) => row.name));
	const retained = existing.filter(
		(organization) => !importedNames.has(organization.name),
	);
	await deps.organizations.replaceAllByTenant(input.tenantId, [
		...retained,
		...imported,
	]);
	const newOrganizationCount = imported.filter(
		(organization) => !existing.some((item) => item.id === organization.id),
	).length;
	return {
		ok: true as const,
		organizationCount: newOrganizationCount || parsed.rows.length,
	};
}
