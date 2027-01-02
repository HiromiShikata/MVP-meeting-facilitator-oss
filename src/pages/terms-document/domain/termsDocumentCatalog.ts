import type { TermsDocumentKind } from "../../../domain/entity/TermsDocument";

export const TERMS_DOCUMENT_KIND_BY_PATH = {
	"/terms": "termsOfService",
	"/privacy": "privacyPolicy",
	"/legal/commercial-transactions": "specifiedCommercialTransactions",
} as const satisfies Record<string, TermsDocumentKind>;

export const TERMS_DOCUMENT_PATH_BY_KIND = {
	termsOfService: "/terms",
	privacyPolicy: "/privacy",
	specifiedCommercialTransactions: "/legal/commercial-transactions",
} as const satisfies Record<TermsDocumentKind, string>;

export const TERMS_DOCUMENT_TITLES: Record<TermsDocumentKind, string> = {
	termsOfService: "利用規約",
	privacyPolicy: "プライバシーポリシー",
	specifiedCommercialTransactions: "特定商取引法に基づく表示",
};
