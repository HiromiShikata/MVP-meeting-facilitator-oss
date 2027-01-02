import { useState } from "react";
import { Alert, Button, Card, Input, Label } from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import type {
	IdentityProviderInput,
	IdentityProviderView,
} from "../../domain/identityProvider";
import SamlEndpointsPanel from "./SamlEndpointsPanel";
import OidcRedirectUriPanel from "./OidcRedirectUriPanel";
import "./sso-settings.css";

export type SsoEndpointUrls = {
	metadataUrl: string;
	acsUrl: string;
	redirectUri: string;
};

export type SsoSettingsFormProps = {
	initial: IdentityProviderView | null;
	errorMessage: string | null;
	endpoints?: SsoEndpointUrls | null;
	onSave: (input: IdentityProviderInput) => void;
};

type Protocol = IdentityProviderInput["protocol"];

const protocolTabs: Array<{ protocol: Protocol; label: string }> = [
	{ protocol: "saml", label: "SAML 2.0" },
	{ protocol: "openIdConnect", label: "OpenID Connect" },
];

export default function SsoSettingsForm({
	initial,
	errorMessage,
	endpoints = null,
	onSave,
}: SsoSettingsFormProps) {
	const [protocol, setProtocol] = useState<Protocol>(
		initial?.protocol ?? "saml",
	);
	const [enabled, setEnabled] = useState(initial?.enabled ?? false);
	const samlInitial = initial?.protocol === "saml" ? initial : null;
	const oidcInitial = initial?.protocol === "openIdConnect" ? initial : null;
	const [entityId, setEntityId] = useState(samlInitial?.entityId ?? "");
	const [ssoUrl, setSsoUrl] = useState(samlInitial?.ssoUrl ?? "");
	const [certificatePem, setCertificatePem] = useState(
		samlInitial?.certificatePem ?? "",
	);
	const [issuer, setIssuer] = useState(oidcInitial?.issuer ?? "");
	const [clientId, setClientId] = useState(oidcInitial?.clientId ?? "");
	const [clientSecret, setClientSecret] = useState("");

	return (
		<Card>
			<form
				className="form-stack"
				onSubmit={(event) => {
					event.preventDefault();
					if (protocol === "saml")
						onSave({ protocol, enabled, entityId, ssoUrl, certificatePem });
					else {
						onSave({
							protocol,
							enabled,
							issuer,
							clientId,
							...(clientSecret === "" ? {} : { clientSecret }),
						});
						setClientSecret("");
					}
				}}
			>
				<div role="tablist" className="sso-tabs">
					{protocolTabs.map((tab) => (
						<button
							key={tab.protocol}
							type="button"
							role="tab"
							aria-selected={protocol === tab.protocol}
							onClick={() => setProtocol(tab.protocol)}
						>
							{tab.label}
						</button>
					))}
				</div>
				{protocol === "saml" ? (
					<>
						{endpoints !== null && (
							<div className="sso-endpoints">
								<SamlEndpointsPanel
									metadataUrl={endpoints.metadataUrl}
									acsUrl={endpoints.acsUrl}
								/>
							</div>
						)}
						<Label htmlFor="sso-saml-entity-id">エンティティ ID</Label>
						<Input
							id="sso-saml-entity-id"
							name="entityId"
							value={entityId}
							onChange={(event) => setEntityId(event.target.value)}
						/>
						<Label htmlFor="sso-saml-sso-url">SSO URL</Label>
						<Input
							id="sso-saml-sso-url"
							name="ssoUrl"
							value={ssoUrl}
							onChange={(event) => setSsoUrl(event.target.value)}
						/>
						<Label htmlFor="sso-saml-certificate">証明書</Label>
						<textarea
							id="sso-saml-certificate"
							name="certificatePem"
							rows={5}
							value={certificatePem}
							onChange={(event) => setCertificatePem(event.target.value)}
						/>
					</>
				) : (
					<>
						{endpoints !== null && (
							<div className="sso-endpoints">
								<OidcRedirectUriPanel redirectUri={endpoints.redirectUri} />
							</div>
						)}
						<Label htmlFor="sso-oidc-issuer">Issuer</Label>
						<Input
							id="sso-oidc-issuer"
							name="issuer"
							value={issuer}
							onChange={(event) => setIssuer(event.target.value)}
						/>
						<Label htmlFor="sso-oidc-client-id">クライアント ID</Label>
						<Input
							id="sso-oidc-client-id"
							name="clientId"
							value={clientId}
							onChange={(event) => setClientId(event.target.value)}
						/>
						<Label htmlFor="sso-oidc-client-secret">
							クライアントシークレット
						</Label>
						<Input
							id="sso-oidc-client-secret"
							name="clientSecret"
							type="password"
							autoComplete="off"
							placeholder={oidcInitial === null ? "" : "変更する場合のみ入力"}
							value={clientSecret}
							onChange={(event) => setClientSecret(event.target.value)}
						/>
					</>
				)}
				<label className="sso-enabled-row">
					<input
						id="sso-enabled"
						type="checkbox"
						checked={enabled}
						onChange={(event) => setEnabled(event.target.checked)}
					/>
					このテナントで SSO を有効にする
				</label>
				{errorMessage && <Alert>{errorMessage}</Alert>}
				<Button type="submit">接続を保存</Button>
			</form>
		</Card>
	);
}
