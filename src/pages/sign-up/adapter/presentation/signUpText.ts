import type { SignUpAccountProblem } from "../../domain/SignUp";
import { SIGN_UP_MIN_PASSWORD_LENGTH } from "../../domain/SignUp";

export const SIGN_UP_NETWORK_ERROR =
	"送信できませんでした。もう一度お試しください";

export const SIGN_UP_NOT_ACCEPTED_TEXT =
	"現在、新規のお申し込みを受け付けていません。";

export const SIGN_UP_TOO_MANY_MAIL_REQUESTS_TEXT =
	"確認メールの送信回数が多すぎます。しばらく時間をおいてから、もう一度お試しください";

export const SIGN_UP_ACCOUNT_PROBLEM_TEXT: Record<
	SignUpAccountProblem,
	string
> = {
	fieldsEmpty: "未入力の項目があります",
	emailInvalid: "メールアドレスの形式が正しくありません",
	slugInvalid: "URLは英小文字・数字・ハイフンの2〜32文字で入力してください",
	passwordTooShort: `パスワードは${SIGN_UP_MIN_PASSWORD_LENGTH}文字以上で入力してください`,
};

export const SIGN_UP_ACCOUNT_SUBMIT_ERROR_TEXT: Record<string, string> = {
	invalidEmail: "メールアドレスの形式が正しくありません",
	passwordTooShort: `パスワードは${SIGN_UP_MIN_PASSWORD_LENGTH}文字以上で入力してください`,
	slugInvalid: "URLは英小文字・数字・ハイフンの2〜32文字で入力してください",
	slugDuplicated: "このURLはすでに使われています。入力し直してください",
	slugReserved: "このURLは使えません。入力し直してください",
	companyNameEmpty: "会社名を入力してください",
	emailNotVerified: "メールアドレスの確認をやり直してください",
	termsNotAgreed: "規約が更新されました。申込みからやり直してください",
};

export const SIGN_UP_CODE_FORMAT_TEXT =
	"確認コードは6桁の数字で入力してください";

export const SIGN_UP_VERIFY_ERROR_TEXT: Record<string, string> = {
	codeMismatch: "確認コードが違います。もう一度入力してください",
	codeExpired: "確認コードの有効期限が切れました。確認メールを再送してください",
	codeLocked:
		"入力の失敗が多すぎるため、このコードは使えません。確認メールを再送してください",
	codeUsed: "このコードは使用済みです。確認メールを再送してください",
	notRequested: "確認コードが送信されていません。確認メールを再送してください",
};

export const SIGN_UP_CHECKOUT_ERROR_TEXT: Record<string, string> = {
	invalidPlan: "料金プランを確認できませんでした。画面を読み込み直してください",
	termsNotAgreed: "規約が更新されました。申込みからやり直してください",
	contractExists: "すでに契約があります",
	unauthenticated: "セッションが切れました。申込みからやり直してください",
	invalidCredentials: "セッションが切れました。申込みからやり直してください",
};

export const SIGN_UP_PAY_ERROR_TEXT: Record<string, string> = {
	...SIGN_UP_ACCOUNT_SUBMIT_ERROR_TEXT,
	...SIGN_UP_CHECKOUT_ERROR_TEXT,
};

export const SIGN_UP_LOAD_ERROR_TEXT =
	"料金または規約を読み込めませんでした。もう一度お試しください";

export function formatSignUpYen(amount: number): string {
	return `${amount.toLocaleString("ja-JP")}円`;
}

export function formatSignUpVersion(effectiveFromIso: string): string {
	const date = new Date(effectiveFromIso);
	return `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月版`;
}
