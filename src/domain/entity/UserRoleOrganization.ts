export type UserRoleOrganization = {
	userRoleId: string;
	organizationId: string;
	includeChildren: boolean;
};
import {
	listDescendantOrganizationIds,
	type OrganizationTreeNode,
} from "./Organization";
export type ViewableOrganizationGrant = {
	organizationIds: string[];
	includeChildren: boolean;
};
export function resolveViewableOrganizationIds(
	grant: ViewableOrganizationGrant,
	organizations: OrganizationTreeNode[],
): string[] {
	const result: string[] = [];
	const seen = new Set<string>();
	for (const id of grant.organizationIds) {
		const ids = grant.includeChildren
			? listDescendantOrganizationIds(organizations, id)
			: [id];
		for (const resolvedId of ids)
			if (!seen.has(resolvedId)) {
				seen.add(resolvedId);
				result.push(resolvedId);
			}
	}
	return result;
}
