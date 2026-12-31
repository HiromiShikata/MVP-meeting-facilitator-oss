export type IdentityProviderView =
	| {
			protocol: "openIdConnect";
			enabled: boolean;
			issuer: string;
			clientId: string;
			updatedAtIso: string;
	  }
	| {
			protocol: "saml";
			enabled: boolean;
			entityId: string;
			ssoUrl: string;
			certificatePem: string;
			updatedAtIso: string;
	  };

export type IdentityProviderInput =
	| {
			protocol: "openIdConnect";
			enabled: boolean;
			issuer: string;
			clientId: string;
			clientSecret?: string;
	  }
	| {
			protocol: "saml";
			enabled: boolean;
			entityId: string;
			ssoUrl: string;
			certificatePem: string;
	  };
