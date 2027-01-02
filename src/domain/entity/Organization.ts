export type Organization = {
	id: string;
	tenantId: string;
	name: string;
	parentId: string | null;
};
export type OrganizationTreeNode = { id: string; parentId: string | null };
export function listDescendantOrganizationIds(
	organizations: OrganizationTreeNode[],
	rootId: string,
): string[] {
	const result: string[] = [];
	const pending = [rootId];
	const visited = new Set<string>();
	while (pending.length) {
		const id = pending.shift();
		if (!id || visited.has(id)) continue;
		visited.add(id);
		result.push(id);
		for (const organization of organizations)
			if (organization.parentId === id) pending.push(organization.id);
	}
	return result;
}
