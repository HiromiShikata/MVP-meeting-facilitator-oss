import { useEffect, useState } from "react";
import { PublicPageLayout } from "../../components/ui";
import { productName } from "../../domain/productName";
import SignUpAccountForm, {
	type SignUpAccountField,
} from "./adapter/presentation/SignUpAccountForm";
import SignUpConfirmation from "./adapter/presentation/SignUpConfirmation";
import SignUpEmailVerificationForm from "./adapter/presentation/SignUpEmailVerificationForm";
import {
	SIGN_UP_ACCOUNT_SUBMIT_ERROR_TEXT,
	SIGN_UP_ACCOUNT_PROBLEM_TEXT,
	SIGN_UP_CODE_FORMAT_TEXT,
	SIGN_UP_NETWORK_ERROR,
	SIGN_UP_NOT_ACCEPTED_TEXT,
	SIGN_UP_PAY_ERROR_TEXT,
	SIGN_UP_TOO_MANY_MAIL_REQUESTS_TEXT,
	SIGN_UP_VERIFY_ERROR_TEXT,
} from "./adapter/presentation/signUpText";
import {
	createBillingCheckout,
	createSignUpTenant,
	readSignUpPlan,
	readSignUpTerms,
	sendSignUpEmailCode,
	SignUpApiError,
	verifySignUpEmailCode,
} from "./adapter/repository/signUpApi";
import {
	readSignUpDraft,
	writeSignUpDraft,
} from "./adapter/repository/signUpDraftStore";
import {
	moveSignUpLocation,
	replaceSignUpLocation,
} from "./adapter/repository/signUpLocation";
import { useSignUpRead } from "./adapter/repository/useSignUpRead";
import {
	signUpAccountProblem,
	signUpDocumentsFrom,
	type SignUpAccountValues,
	type SignUpDraft,
	type SignUpStep,
} from "./domain/SignUp";
import { useDocumentTitle } from "../useDocumentTitle";
import { usePaidSignUpInvited } from "../../components/ui/paidSignUpFlag";

export type SignUpPageProps = { step: SignUpStep };

function errorTextOf(error: unknown, messages: Record<string, string>): string {
	if (error instanceof SignUpApiError) {
		if (error.status === 429) return SIGN_UP_TOO_MANY_MAIL_REQUESTS_TEXT;
		if (error.reason === "http403" || error.reason === "signUpNotAccepted")
			return SIGN_UP_NOT_ACCEPTED_TEXT;
		const text = messages[error.reason];
		if (text !== undefined) return text;
	}
	return SIGN_UP_NETWORK_ERROR;
}

function accountValuesOf(draft: SignUpDraft | null): SignUpAccountValues {
	if (draft === null)
		return { companyName: "", slug: "", name: "", email: "", password: "" };
	return {
		companyName: draft.companyName,
		slug: draft.slug,
		name: draft.name,
		email: draft.email,
		password: draft.password,
	};
}

function SignUpAccountStep() {
	const invited = usePaidSignUpInvited();
	const [values, setValues] = useState(() =>
		accountValuesOf(readSignUpDraft()),
	);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const onFieldChange = (field: SignUpAccountField, value: string) =>
		setValues((current) => ({ ...current, [field]: value }));
	const onSubmit = async () => {
		const normalized = { ...values, email: values.email.trim() };
		const problem = signUpAccountProblem(normalized);
		if (problem !== null) {
			setErrorMessage(SIGN_UP_ACCOUNT_PROBLEM_TEXT[problem]);
			return;
		}
		setBusy(true);
		setErrorMessage(null);
		try {
			await sendSignUpEmailCode(normalized.email);
			writeSignUpDraft({
				...normalized,
				userEmailVerificationId: null,
				tenantId: null,
			});
			moveSignUpLocation("/verify-email");
		} catch (error) {
			setErrorMessage(errorTextOf(error, SIGN_UP_ACCOUNT_SUBMIT_ERROR_TEXT));
		} finally {
			setBusy(false);
		}
	};
	return (
		<PublicPageLayout productName={productName} width="narrow">
			{invited && <p role="status">{SIGN_UP_NOT_ACCEPTED_TEXT}</p>}
			<SignUpAccountForm
				values={values}
				onFieldChange={onFieldChange}
				errorMessage={errorMessage}
				busy={busy}
				onSubmit={onSubmit}
			/>
		</PublicPageLayout>
	);
}

function SignUpEmailVerificationStep() {
	const [code, setCode] = useState("");
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const draft = readSignUpDraft();
	useEffect(() => {
		if (draft === null) replaceSignUpLocation("/signup");
	}, [draft]);
	if (draft === null) return null;
	const onSubmit = async () => {
		if (!/^\d{6}$/.test(code)) {
			setErrorMessage(SIGN_UP_CODE_FORMAT_TEXT);
			return;
		}
		setBusy(true);
		setErrorMessage(null);
		setNoticeMessage(null);
		try {
			const userEmailVerificationId = await verifySignUpEmailCode({
				email: draft.email,
				code,
			});
			writeSignUpDraft({ ...draft, userEmailVerificationId });
			moveSignUpLocation("/signup/confirm");
		} catch (error) {
			setErrorMessage(errorTextOf(error, SIGN_UP_VERIFY_ERROR_TEXT));
		} finally {
			setBusy(false);
		}
	};
	const onResend = async () => {
		setBusy(true);
		setErrorMessage(null);
		setNoticeMessage(null);
		try {
			await sendSignUpEmailCode(draft.email);
			setNoticeMessage("確認メールを再送しました");
		} catch (error) {
			setErrorMessage(errorTextOf(error, SIGN_UP_ACCOUNT_SUBMIT_ERROR_TEXT));
		} finally {
			setBusy(false);
		}
	};
	return (
		<PublicPageLayout productName={productName} width="narrow">
			<SignUpEmailVerificationForm
				email={draft.email}
				code={code}
				onCodeChange={setCode}
				errorMessage={errorMessage}
				noticeMessage={noticeMessage}
				busy={busy}
				onSubmit={onSubmit}
				onResend={onResend}
			/>
		</PublicPageLayout>
	);
}

function SignUpConfirmationStep() {
	const planRead = useSignUpRead(readSignUpPlan);
	const termsRead = useSignUpRead(readSignUpTerms);
	const [consented, setConsented] = useState(false);
	const [payErrorMessage, setPayErrorMessage] = useState<string | null>(null);
	const [tenantRefused, setTenantRefused] = useState(false);
	const [busy, setBusy] = useState(false);
	const draft = readSignUpDraft();
	useEffect(() => {
		if (draft === null || draft.userEmailVerificationId === null)
			replaceSignUpLocation("/signup");
	}, [draft]);
	if (draft === null || draft.userEmailVerificationId === null) return null;
	const plan = planRead.state.status === "loaded" ? planRead.state.value : null;
	const versions =
		termsRead.state.status === "loaded" ? termsRead.state.value : null;
	const documents = versions === null ? null : signUpDocumentsFrom(versions);
	const loadFailed =
		planRead.state.status === "failed" ||
		termsRead.state.status === "failed" ||
		(versions !== null && documents === null);
	const onPay = async () => {
		if (plan === null || versions === null || documents === null) return;
		const current = readSignUpDraft();
		if (current === null || current.userEmailVerificationId === null) return;
		setBusy(true);
		setPayErrorMessage(null);
		setTenantRefused(false);
		try {
			if (current.tenantId === null) {
				const tenantId = await createSignUpTenant({
					userEmailVerificationId: current.userEmailVerificationId,
					email: current.email,
					companyName: current.companyName,
					slug: current.slug,
					name: current.name,
					password: current.password,
					agreedTermsDocumentVersionIds: versions.map((version) => version.id),
				});
				writeSignUpDraft({ ...current, password: "", tenantId });
			}
			location.href = await createBillingCheckout(plan.id);
		} catch (error) {
			setPayErrorMessage(errorTextOf(error, SIGN_UP_PAY_ERROR_TEXT));
			setTenantRefused(
				error instanceof SignUpApiError && readSignUpDraft()?.tenantId === null,
			);
		} finally {
			setBusy(false);
		}
	};
	return (
		<PublicPageLayout productName={productName} width="wide">
			<SignUpConfirmation
				plan={plan}
				documents={documents}
				loadFailed={loadFailed}
				onRetryLoad={() => {
					planRead.reload();
					termsRead.reload();
				}}
				consented={consented}
				onConsentChange={setConsented}
				payErrorMessage={payErrorMessage}
				tenantRefused={tenantRefused}
				busy={busy}
				onPay={onPay}
			/>
		</PublicPageLayout>
	);
}

export function SignUpPage({ step }: SignUpPageProps) {
	useDocumentTitle(
		step === "account"
			? "申込み"
			: step === "emailVerification"
				? "メールアドレスの確認"
				: "申込みの最終確認",
	);
	if (step === "account") return <SignUpAccountStep />;
	if (step === "emailVerification") return <SignUpEmailVerificationStep />;
	return <SignUpConfirmationStep />;
}
