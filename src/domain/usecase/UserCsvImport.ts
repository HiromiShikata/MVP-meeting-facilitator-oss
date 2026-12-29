import { parseUserCsv } from "../entity/UserCsvRow";
import type {
	OrganizationRepository,
	RoleRepository,
	UserRepository,
	UserRoleGrantRepository,
} from "./adapter-interface/repository";
export async function UserCsvImport(
	deps: {
		users: UserRepository;
		organizations: OrganizationRepository;
		roles: RoleRepository;
		grants: UserRoleGrantRepository;
		clock: { nowIso(): string };
	},
	input: { tenantId: string; csvText: string },
) {
	const parsed = parseUserCsv(input.csvText);
	if (!parsed.ok) return parsed;
	const [organizations, roles] = await Promise.all([
		deps.organizations.listByTenant(input.tenantId),
		deps.roles.listByTenant(input.tenantId),
	]);
	const errors = [...parsed.rows].flatMap((row, index) => {
		const result = [];
		if (
			!organizations.some(
				(organization) => organization.name === row.organizationName,
			)
		)
			result.push({ line: index + 2, message: "Organization is not defined" });
		const role = roles.find((candidate) => candidate.name === row.roleName);
		if (!role) result.push({ line: index + 2, message: "Role is not defined" });
		for (const name of row.viewableOrganizationNames)
			if (!organizations.some((organization) => organization.name === name))
				result.push({
					line: index + 2,
					message: "Viewable organization is not defined",
				});
		return result;
	});
	if (errors.length) return { ok: false as const, errors };
	let createdCount = 0;
	let updatedCount = 0;
	const invitationTokens: string[] = [];
	for (const row of parsed.rows) {
		const existing = await deps.users.findByTenantAndEmail(
			input.tenantId,
			row.email,
		);
		const user = existing ?? {
			id: crypto.randomUUID(),
			tenantId: input.tenantId,
			name: row.name,
			email: row.email,
			organizationId: null,
			status: "active" as const,
			passwordHash: null,
		};
		user.name = row.name;
		user.organizationId =
			organizations.find(
				(organization) => organization.name === row.organizationName,
			)?.id ?? null;
		await deps.users.save(user);
		const role = roles.find((candidate) => candidate.name === row.roleName);
		const viewableOrganizationIds = row.viewableOrganizationNames
			.map(
				(name) =>
					organizations.find((organization) => organization.name === name)?.id,
			)
			.filter((id): id is string => Boolean(id));
		await deps.grants.replaceByUser(user.id, [
			{
				userId: user.id,
				roleId: role?.id as string,
				viewableOrganizationIds,
				includeChildren: false,
			},
		]);
		if (existing) {
			updatedCount += 1;
		} else {
			createdCount += 1;
			invitationTokens.push(crypto.randomUUID());
		}
	}
	return createdCount > 0 && updatedCount > 0
		? { ok: true as const, createdCount, updatedCount, invitationTokens }
		: { ok: true as const, createdCount, updatedCount };
}
