import SamlEndpointsPanel from "./SamlEndpointsPanel";

const meta = {
	component: SamlEndpointsPanel,
	args: {
		metadataUrl: "https://app.example.com/api/sso/example-tenant/saml/metadata",
		acsUrl: "https://app.example.com/api/sso/saml/acs",
	},
};
export default meta;
export const Default = {};
