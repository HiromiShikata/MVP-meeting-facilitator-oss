export const TERMS_DOCUMENT_KINDS = [
	"termsOfService",
	"privacyPolicy",
	"specifiedCommercialTransactions",
] as const;
export type TermsDocumentKind = (typeof TERMS_DOCUMENT_KINDS)[number];
export type TermsDocument = { kind: TermsDocumentKind };
