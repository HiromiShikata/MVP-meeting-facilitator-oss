export type SignUpStep = "account" | "emailVerification" | "confirmation";

import { isEmailAddressFormat } from "../../../domain/entity/EmailAddress";

export const SIGN_UP_MIN_PASSWORD_LENGTH = 8;
export const SIGN_UP_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/;

export type SignUpAccountValues = {
	companyName: string;
	slug: string;
	name: string;
	email: string;
	password: string;
};

export type SignUpDraft = SignUpAccountValues & {
	userEmailVerificationId: string | null;
	tenantId: string | null;
};

export type SignUpAccountProblem =
	"fieldsEmpty" | "emailInvalid" | "slugInvalid" | "passwordTooShort";

export function signUpAccountProblem(
	values: SignUpAccountValues,
): SignUpAccountProblem | null {
	if (
		values.companyName === "" ||
		values.name === "" ||
		values.email.trim() === "" ||
		values.password === ""
	)
		return "fieldsEmpty";
	if (!isEmailAddressFormat(values.email.trim())) return "emailInvalid";
	if (!SIGN_UP_SLUG_PATTERN.test(values.slug)) return "slugInvalid";
	if (values.password.length < SIGN_UP_MIN_PASSWORD_LENGTH)
		return "passwordTooShort";
	return null;
}

export type SignUpPlan = {
	id: string;
	monthlyAmountIncludingTaxYen: number;
	monthlyAmountExcludingTaxYen: number;
	taxAmountYen: number;
	includedMeetingMinutes: number;
};

export type SignUpTermsKind =
	"termsOfService" | "privacyPolicy" | "specifiedCommercialTransactions";

export type SignUpTermsVersion = {
	id: string;
	kind: SignUpTermsKind;
	markdownBody: string;
	effectiveFromIso: string;
};

export type SignUpDocument = {
	label: string;
	path: string;
	effectiveFromIso: string;
};

const SIGN_UP_DOCUMENT_LINKS: ReadonlyArray<{
	kind: SignUpTermsKind;
	label: string;
	path: string;
}> = [
	{ kind: "termsOfService", label: "利用規約", path: "/terms" },
	{ kind: "privacyPolicy", label: "プライバシーポリシー", path: "/privacy" },
	{
		kind: "specifiedCommercialTransactions",
		label: "特定商取引法に基づく表示",
		path: "/legal/commercial-transactions",
	},
];

export function signUpDocumentsFrom(
	versions: ReadonlyArray<SignUpTermsVersion>,
): SignUpDocument[] | null {
	const documents: SignUpDocument[] = [];
	for (const link of SIGN_UP_DOCUMENT_LINKS) {
		const version = versions.find((candidate) => candidate.kind === link.kind);
		if (!version) return null;
		documents.push({
			label: link.label,
			path: link.path,
			effectiveFromIso: version.effectiveFromIso,
		});
	}
	return documents;
}
