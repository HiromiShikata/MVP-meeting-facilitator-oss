import UserInviteDialog from "./UserInviteDialog";

const meta = { component: UserInviteDialog };
export default meta;
export const Default = {
	args: {
		roles: [],
		organizations: [],
		onSubmit: () => undefined,
		onCancel: () => undefined,
	},
};
