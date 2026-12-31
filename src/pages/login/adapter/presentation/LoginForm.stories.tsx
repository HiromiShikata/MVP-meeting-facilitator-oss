import type { Decorator } from "@storybook/react-vite";
import { PublicPageLayout } from "../../../../components/ui";
import { productName } from "../../../../domain/productName";
import LoginForm from "./LoginForm";

const withPublicLayout: Decorator = (Story) => (
	<PublicPageLayout productName={productName} width="narrow">
		<Story />
	</PublicPageLayout>
);

const meta = {
	component: LoginForm,
	decorators: [withPublicLayout],
	args: {
		onSubmit: () => undefined,
		errorMessage: null,
		googleLogin: false,
		ssoTenantSlug: null,
		paidLayout: true,
	},
};
export default meta;
export const PasswordOnly = {};
export const WithGoogleAndSso = {
	args: { googleLogin: true, ssoTenantSlug: "example-tenant" },
};
export const WithError = {
	args: {
		googleLogin: true,
		ssoTenantSlug: "example-tenant",
		errorMessage: "ログインに失敗しました",
	},
};
