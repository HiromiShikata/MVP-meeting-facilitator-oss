import SignUpEmailVerificationForm from "./SignUpEmailVerificationForm";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: SignUpEmailVerificationForm,
};
export default meta;

const base = {
	email: "info@kakuu.example",
	code: "",
	onCodeChange: () => undefined,
	errorMessage: null,
	noticeMessage: null,
	busy: false,
	onSubmit: () => undefined,
	onResend: () => undefined,
};

export const Default = { args: base };

export const WrongCode = {
	args: {
		...base,
		code: "123456",
		errorMessage: "確認コードが違います。もう一度入力してください",
	},
};

export const Expired = {
	args: {
		...base,
		code: "123456",
		errorMessage:
			"確認コードの有効期限が切れました。確認メールを再送してください",
	},
};

export const TooManyAttempts = {
	args: {
		...base,
		code: "123456",
		errorMessage:
			"入力の失敗が多すぎるため、このコードは使えません。確認メールを再送してください",
	},
};

export const Resent = {
	args: {
		...base,
		noticeMessage: "確認メールを再送しました",
	},
};
