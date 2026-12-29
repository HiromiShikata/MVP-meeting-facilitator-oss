import { describe, expect, it } from "vitest";
import { samlEndpointUrls } from "./samlEndpointUrls";

describe("samlEndpointUrls", () => {
	it("builds the service provider metadata and ACS URLs from the origin and tenant slug", () => {
		expect(
			samlEndpointUrls("https://app.example.com", "example-tenant"),
		).toEqual({
			metadataUrl:
				"https://app.example.com/api/sso/example-tenant/saml/metadata",
			acsUrl: "https://app.example.com/api/sso/saml/acs",
		});
	});
});
