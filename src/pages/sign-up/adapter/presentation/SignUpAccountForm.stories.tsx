import SignUpAccountForm from "./SignUpAccountForm";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: SignUpAccountForm,
};
export default meta;

const values = {
	companyName: "架空商事株式会社",
	slug: "kakuu-seisaku",
	name: "青山花子",
	email: "info@kakuu.example",
	password: "password-example",
};

export const Default = {
	args: {
		values,
		onFieldChange: () => undefined,
		errorMessage: null,
		busy: false,
		onSubmit: () => undefined,
	},
};

export const Empty = {
	args: {
		values: { companyName: "", slug: "", name: "", email: "", password: "" },
		onFieldChange: () => undefined,
		errorMessage: null,
		busy: false,
		onSubmit: () => undefined,
	},
};

export const WithError = {
	args: {
		values: { ...values, password: "short" },
		onFieldChange: () => undefined,
		errorMessage: "パスワードは8文字以上で入力してください",
		busy: false,
		onSubmit: () => undefined,
	},
};

export const Sending = {
	args: {
		values,
		onFieldChange: () => undefined,
		errorMessage: null,
		busy: true,
		onSubmit: () => undefined,
	},
};
