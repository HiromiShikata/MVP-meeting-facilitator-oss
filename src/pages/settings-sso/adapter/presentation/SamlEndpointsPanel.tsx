import { LabelValueList } from "../../../../components/ui";
import { CopyValueButton } from "../../../../components/ui/CopyValueButton";

export type SamlEndpointsPanelProps = {
	metadataUrl: string;
	acsUrl: string;
};

export default function SamlEndpointsPanel({
	metadataUrl,
	acsUrl,
}: SamlEndpointsPanelProps) {
	return (
		<LabelValueList
			items={[
				{
					label: "SP メタデータ URL",
					value: (
						<>
							<code>{metadataUrl}</code>{" "}
							<CopyValueButton value={metadataUrl} label="SP メタデータ URL" />
						</>
					),
				},
				{
					label: "ACS URL",
					value: (
						<>
							<code>{acsUrl}</code>{" "}
							<CopyValueButton value={acsUrl} label="ACS URL" />
						</>
					),
				},
			]}
		/>
	);
}
