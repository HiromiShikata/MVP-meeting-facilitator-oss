import type { Organization } from "../entity/Organization";
export function resolveUserRoleOrganizationVisibility(
	_ownOrganizationIds: string[],
	viewableOrganizations: { organizationId: string; includeChildren: boolean }[],
	organizations: Pick<Organization, "id" | "parentId">[],
): string[] {
	const visible = new Set<string>();
	for (const grant of viewableOrganizations) {
		visible.add(grant.organizationId);
		if (!grant.includeChildren) continue;
		const queue = [grant.organizationId];
		const expanded = new Set<string>();
		while (queue.length) {
			const parentId = queue.shift();
			if (!parentId || expanded.has(parentId)) continue;
			expanded.add(parentId);
			for (const organization of organizations)
				if (organization.parentId === parentId) {
					visible.add(organization.id);
					queue.push(organization.id);
				}
		}
	}
	return [...visible];
}
export const resolveViewableOrganizationIds =
	resolveUserRoleOrganizationVisibility;
