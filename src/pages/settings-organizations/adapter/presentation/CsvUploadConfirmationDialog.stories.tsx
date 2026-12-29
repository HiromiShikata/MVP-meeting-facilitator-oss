import CsvUploadConfirmationDialog from "./CsvUploadConfirmationDialog";

const meta = { component: CsvUploadConfirmationDialog };
export default meta;
export const Default = {
	args: {
		importRows: [],
		errorRows: [],
		onCancel: () => undefined,
		onImport: () => undefined,
	},
};
