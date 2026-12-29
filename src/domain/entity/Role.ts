import type { PermissionKey } from "./Permission";
export type Role = {
	id: string;
	tenantId: string;
	name: string;
	fixed: "owner" | "superAdmin" | null;
	permissions: PermissionKey[];
};
