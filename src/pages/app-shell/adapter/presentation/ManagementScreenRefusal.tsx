import { Alert, PageHeading } from "../../../../components/ui";

export default function ManagementScreenRefusal({
	title,
	message,
}: {
	title: string;
	message: string;
}) {
	return (
		<>
			<PageHeading title={title} />
			<Alert>{message}</Alert>
		</>
	);
}
