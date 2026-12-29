import HeaderBar from "./HeaderBar";

const meta = { component: HeaderBar };
export default meta;
export const Default = {
	args: {
		productName: "Facilitator",
		tenantName: "架空商事株式会社",
		userName: "青山花子",
		navigationOpen: false,
		onMenu: () => undefined,
		onLogout: () => undefined,
	},
};
