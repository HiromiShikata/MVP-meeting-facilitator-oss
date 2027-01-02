import {
	PublicPageLayout,
	SectionCard,
	LoadingStatus,
} from "../../../../components/ui";
import "./PublicStatusPage.css";
import { useDocumentTitle } from "../../../useDocumentTitle";

export type PublicStatusPageProps = {
	productName: string;
	title: string;
	message?: string;
	isLoading?: boolean;
	link?: { href: string; label: string };
};

export default function PublicStatusPage({
	productName,
	title,
	message,
	isLoading = false,
	link,
}: PublicStatusPageProps) {
	useDocumentTitle(title);
	return (
		<PublicPageLayout productName={productName} width="narrow">
			<SectionCard title={title}>
				{isLoading && <LoadingStatus />}
				{!isLoading && message !== undefined && <p role="status">{message}</p>}
				{link !== undefined && (
					<a className="public-status-link" href={link.href}>
						{link.label}
					</a>
				)}
			</SectionCard>
		</PublicPageLayout>
	);
}
