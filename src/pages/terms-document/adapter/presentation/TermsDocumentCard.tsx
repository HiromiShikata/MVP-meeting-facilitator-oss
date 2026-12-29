import { LabelValueList, SectionCard } from "../../../../components/ui";
import TermsDocumentBody from "./TermsDocumentBody";
import "./terms-document.css";

export type TermsDocumentCardProps = {
	title: string;
	effectiveFromIso: string;
	markdownBody: string;
};

const formatEffectiveDate = (iso: string) =>
	new Intl.DateTimeFormat("ja-JP", {
		timeZone: "Asia/Tokyo",
		year: "numeric",
		month: "long",
		day: "numeric",
	}).format(new Date(iso));

export default function TermsDocumentCard({
	title,
	effectiveFromIso,
	markdownBody,
}: TermsDocumentCardProps) {
	return (
		<SectionCard title={title}>
			<div className="terms-document-meta">
				<LabelValueList
					items={[
						{ label: "施行日", value: formatEffectiveDate(effectiveFromIso) },
					]}
				/>
			</div>
			<TermsDocumentBody markdownBody={markdownBody} />
		</SectionCard>
	);
}
