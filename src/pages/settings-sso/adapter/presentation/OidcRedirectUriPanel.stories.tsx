import OidcRedirectUriPanel from "./OidcRedirectUriPanel";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: OidcRedirectUriPanel,
	args: { redirectUri: "https://app.example.com/api/sso/oidc/callback" },
};
export default meta;
export const Default = {};
