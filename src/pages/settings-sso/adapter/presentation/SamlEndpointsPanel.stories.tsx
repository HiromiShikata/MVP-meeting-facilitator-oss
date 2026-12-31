import SamlEndpointsPanel from "./SamlEndpointsPanel";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: SamlEndpointsPanel,
	args: {
		metadataUrl: "https://app.example.com/api/sso/example-tenant/saml/metadata",
		acsUrl: "https://app.example.com/api/sso/saml/acs",
	},
};
export default meta;
export const Default = {};
