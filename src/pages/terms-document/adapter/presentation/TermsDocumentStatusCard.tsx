import { Alert, SectionCard, LoadingStatus } from "../../../../components/ui";

export type TermsDocumentStatusCardProps = {
	title: string;
	message: string;
	isError: boolean;
	isLoading?: boolean;
};

export default function TermsDocumentStatusCard({
	title,
	message,
	isError,
	isLoading = false,
}: TermsDocumentStatusCardProps) {
	return (
		<SectionCard title={title}>
			{isLoading && <LoadingStatus />}
			{!isLoading &&
				(isError ? <Alert>{message}</Alert> : <p role="status">{message}</p>)}
		</SectionCard>
	);
}
