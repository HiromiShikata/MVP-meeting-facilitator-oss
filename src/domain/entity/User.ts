export type User = {
	id: string;
	tenantId: string;
	name: string;
	email: string;
	organizationId: string | null;
	status: "active" | "suspended";
	passwordHash: string | null;
};
