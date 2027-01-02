import type { Meta, StoryObj } from "@storybook/react-vite";
import UserDetailProfile from "./UserDetailProfile";
const meta = {
	title: "Foundation/UserDetailProfile",
	component: UserDetailProfile,
	args: {
		name: "青山花子",
		email: "aoyama.hanako@platform.example",
		organizationName: "架空商事株式会社",
	},
} satisfies Meta<typeof UserDetailProfile>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
