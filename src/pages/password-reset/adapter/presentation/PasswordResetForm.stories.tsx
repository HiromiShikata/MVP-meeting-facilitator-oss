import type { Decorator } from "@storybook/react-vite";
import { PublicPageLayout } from "../../../../components/ui";
import { productName } from "../../../../domain/productName";
import PasswordResetForm from "./PasswordResetForm";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const withPublicLayout: Decorator = (Story) => (
	<PublicPageLayout productName={productName} width="narrow">
		<Story />
	</PublicPageLayout>
);

const meta = {
	component: PasswordResetForm,
	decorators: [paidSignUpOnStory, withPublicLayout],
	args: {
		errorMessage: null,
		completed: false,
		onRequestCode: () => undefined,
		onConfirm: () => undefined,
	},
};
export default meta;
export const Default = {};
export const RequestSent = { args: { requestSent: true } };
export const ResetCodeRejected = {
	args: {
		requestSent: true,
		errorMessage: "確認コードが正しくないか、期限が切れています",
	},
};
export const RequestFailed = {
	args: { errorMessage: "メールを送信できませんでした" },
};
export const Completed = { args: { completed: true } };
