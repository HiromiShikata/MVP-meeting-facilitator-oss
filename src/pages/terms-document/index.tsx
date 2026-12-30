import { PublicPageLayout } from "../../components/ui";
import type { TermsDocumentKind } from "../../domain/entity/TermsDocument";
import TermsDocumentCard from "./adapter/presentation/TermsDocumentCard";
import TermsDocumentStatusCard from "./adapter/presentation/TermsDocumentStatusCard";
import { useTermsDocumentRead } from "./adapter/repository/useTermsDocumentRead";
import { TERMS_DOCUMENT_TITLES } from "./domain/termsDocumentCatalog";
import type { TermsDocumentReadState } from "./domain/TermsDocumentReadState";
import { useDocumentTitle } from "../useDocumentTitle";

export type TermsDocumentPageProps = {
	productName: string;
	kind: TermsDocumentKind;
};

export function TermsDocumentPage({
	productName,
	kind,
}: TermsDocumentPageProps) {
	useDocumentTitle(TERMS_DOCUMENT_TITLES[kind]);
	const state = useTermsDocumentRead(kind);
	return (
		<PublicPageLayout productName={productName} width="wide">
			<TermsDocumentContent state={state} kind={kind} />
		</PublicPageLayout>
	);
}

function TermsDocumentContent({
	state,
	kind,
}: {
	state: TermsDocumentReadState;
	kind: TermsDocumentKind;
}) {
	const title = TERMS_DOCUMENT_TITLES[kind];
	switch (state.status) {
		case "loading":
			return (
				<TermsDocumentStatusCard
					title={title}
					message=""
					isLoading
					isError={false}
				/>
			);
		case "ready":
			return (
				<TermsDocumentCard
					title={title}
					effectiveFromIso={state.version.effectiveFromIso}
					markdownBody={state.version.markdownBody}
				/>
			);
		case "notPublished":
			return (
				<TermsDocumentStatusCard
					title={title}
					message="この文書はまだ公開されていません"
					isError={false}
				/>
			);
		case "forbidden":
			return (
				<TermsDocumentStatusCard
					title={title}
					message="この文書を表示する権限がありません"
					isError
				/>
			);
		case "error":
			return (
				<TermsDocumentStatusCard
					title={title}
					message={
						state.httpStatus === null
							? "通信に失敗しました"
							: `読み込めませんでした（HTTP ${state.httpStatus}）`
					}
					isError
				/>
			);
	}
}
