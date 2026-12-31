import type { Organization } from "../entity/Organization";

export function hasRootOrganizationFullReach(
	grants: { includeChildren: boolean; viewableOrganizationIds: string[] }[],
	organizations: Pick<Organization, "id" | "parentId">[],
): boolean {
	const rootOrganizationIds = organizations
		.filter((organization) => organization.parentId === null)
		.map((organization) => organization.id);
	if (rootOrganizationIds.length === 0) return false;
	return rootOrganizationIds.every((rootOrganizationId) =>
		grants.some(
			(grant) =>
				grant.includeChildren &&
				grant.viewableOrganizationIds.includes(rootOrganizationId),
		),
	);
}
