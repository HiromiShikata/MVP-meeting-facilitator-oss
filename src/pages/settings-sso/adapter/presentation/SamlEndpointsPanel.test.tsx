import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SamlEndpointsPanel from "./SamlEndpointsPanel";

describe("SamlEndpointsPanel", () => {
	it("shows the metadata URL and ACS URL, each with a copy action", () => {
		render(
			<SamlEndpointsPanel
				metadataUrl="https://app.example.com/api/sso/example-tenant/saml/metadata"
				acsUrl="https://app.example.com/api/sso/saml/acs"
			/>,
		);
		expect(
			screen.getByText(
				"https://app.example.com/api/sso/example-tenant/saml/metadata",
			),
		).toBeInTheDocument();
		expect(
			screen.getByText("https://app.example.com/api/sso/saml/acs"),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "SP メタデータ URL をコピー" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "ACS URL をコピー" }),
		).toBeInTheDocument();
	});
});
