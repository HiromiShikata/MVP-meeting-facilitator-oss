import SsoSettingsForm from "./SsoSettingsForm";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const endpoints = {
	metadataUrl: "https://app.example.com/api/sso/example-tenant/saml/metadata",
	acsUrl: "https://app.example.com/api/sso/saml/acs",
	redirectUri: "https://app.example.com/api/sso/oidc/callback",
};

const meta = {
	decorators: [paidSignUpOnStory],
	component: SsoSettingsForm,
	args: {
		initial: null,
		errorMessage: null,
		endpoints,
		onSave: () => undefined,
	},
};
export default meta;
export const SamlNotConfigured = {};
export const SamlSaved = {
	args: {
		initial: {
			protocol: "saml",
			enabled: true,
			entityId: "https://idp.example.com/entity",
			ssoUrl: "https://idp.example.com/sso",
			certificatePem: "-----BEGIN CERTIFICATE-----",
			updatedAtIso: "2026-12-28T00:00:00.000Z",
		},
	},
};
export const OpenIdConnectSaved = {
	args: {
		initial: {
			protocol: "openIdConnect",
			enabled: true,
			issuer: "https://issuer.example.com",
			clientId: "example-client-id",
			updatedAtIso: "2026-12-28T00:00:00.000Z",
		},
	},
};
export const SaveFailed = {
	args: { errorMessage: "接続を保存できませんでした" },
};
