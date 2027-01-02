export type UserRoleGrant = {
	userId: string;
	roleId: string;
	viewableOrganizationIds: string[];
	includeChildren: boolean;
};
