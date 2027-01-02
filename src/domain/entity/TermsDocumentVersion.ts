import type { TermsDocumentKind } from "./TermsDocument";
export type TermsDocumentVersion = {
	id: string;
	kind: TermsDocumentKind;
	markdownBody: string;
	effectiveFromIso: string;
};
