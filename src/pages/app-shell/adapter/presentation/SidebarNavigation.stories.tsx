import type { Meta, StoryObj } from "@storybook/react-vite";
import SidebarNavigation from "./SidebarNavigation";

const meta = { component: SidebarNavigation } satisfies Meta<
	typeof SidebarNavigation
>;
export default meta;
export const Default: StoryObj<typeof meta> = {
	args: {
		tenantSlug: "kakuu",
		isSuperAdmin: false,
		permissions: [
			"inviteAndManageUsers",
			"manageOrganizations",
			"manageRoles",
			"manageTenantSettings",
		],
	},
};
export const WithoutManagementPermission: StoryObj<typeof meta> = {
	args: { tenantSlug: "kakuu", isSuperAdmin: false, permissions: [] },
};
