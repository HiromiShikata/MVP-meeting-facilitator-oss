import { LabelValueList } from "../../../../components/ui";
import { CopyValueButton } from "../../../../components/ui/CopyValueButton";

import "./sso-settings.css";

export type OidcRedirectUriPanelProps = {
	redirectUri: string;
};

export default function OidcRedirectUriPanel({
	redirectUri,
}: OidcRedirectUriPanelProps) {
	return (
		<div className="sso-endpoints">
			<LabelValueList
				items={[
					{
						label: "リダイレクト URI",
						value: (
							<span className="sso-endpoint-value">
								<code>{redirectUri}</code>
								<CopyValueButton value={redirectUri} label="リダイレクト URI" />
							</span>
						),
					},
				]}
			/>
		</div>
	);
}
