import type { Meta, StoryObj } from "@storybook/react-vite";
import ManagementScreenRefusal from "./ManagementScreenRefusal";

const meta = { component: ManagementScreenRefusal } satisfies Meta<
	typeof ManagementScreenRefusal
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Roles: Story = {
	args: { title: "ロール", message: "ロールを見る権限がありません" },
};
export const RolesOnPhone: Story = {
	...Roles,
	globals: { viewport: { value: "mobile1", isRotated: false } },
};
