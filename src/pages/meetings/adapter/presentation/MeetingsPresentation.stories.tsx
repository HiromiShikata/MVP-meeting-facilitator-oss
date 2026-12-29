import MeetingsPresentation from "./MeetingsPresentation";
export default { component: MeetingsPresentation };
export const Default = {
	args: {
		tenantSlug: "tenant",
		rows: [],
		organizations: [],
		facilitators: [],
		canChangeFacilitator: false,
		q: "",
		status: "",
		organization: "",
		onFilterChange: () => {},
		onFacilitatorChange: () => {},
	},
};
