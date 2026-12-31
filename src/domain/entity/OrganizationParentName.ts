import type { Organization } from "./Organization";

type OrganizationNode = Pick<Organization, "id" | "name" | "parentId">;

export const HIDDEN_PARENT_ORGANIZATION_NAME = "表示できない組織";

export const organizationParentName = (
	organization: OrganizationNode,
	visibleOrganizations: readonly OrganizationNode[],
): string => {
	if (!organization.parentId) return "";
	return (
		visibleOrganizations.find((parent) => parent.id === organization.parentId)
			?.name ?? HIDDEN_PARENT_ORGANIZATION_NAME
	);
};
