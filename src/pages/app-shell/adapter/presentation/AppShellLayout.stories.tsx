import type { Meta, StoryObj } from "@storybook/react-vite";
import AppShellLayout from "./AppShellLayout";
const meta = { component: AppShellLayout } satisfies Meta<
	typeof AppShellLayout
>;
export default meta;
export const Default: StoryObj<typeof meta> = {
	args: {
		children: <h1>設定</h1>,
		productName: "Facilitator",
		tenantName: "架空商事株式会社",
		userName: "青山花子",
		tenantSlug: "kakuu",
		isSuperAdmin: true,
		userHref: "/kakuu/settings/users?q=&organization=",
		onLogout: () => undefined,
	},
};
