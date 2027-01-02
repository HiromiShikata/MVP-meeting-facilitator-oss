import type { Decorator } from "@storybook/react-vite";
import { PublicPageLayout } from "../../../../components/ui";
import { productName } from "../../../../domain/productName";
import TwoFactorLoginForm from "./TwoFactorLoginForm";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const withPublicLayout: Decorator = (Story) => (
	<PublicPageLayout productName={productName} width="narrow">
		<Story />
	</PublicPageLayout>
);

const meta = {
	component: TwoFactorLoginForm,
	decorators: [paidSignUpOnStory, withPublicLayout],
	args: { errorMessage: null, onSubmit: () => undefined },
};
export default meta;
export const AuthenticatorCode = {};
export const BackupCode = { args: { defaultBackupCodeMode: true } };
export const WithError = {
	args: { errorMessage: "認証コードが正しくないか、期限が切れています" },
};
