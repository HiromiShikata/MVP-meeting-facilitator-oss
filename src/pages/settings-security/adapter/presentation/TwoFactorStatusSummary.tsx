import { LabelValueList, SectionCard } from "../../../../components/ui";

export type TwoFactorStatusSummaryProps = {
	backupCodesRemaining: number;
};

export default function TwoFactorStatusSummary({
	backupCodesRemaining,
}: TwoFactorStatusSummaryProps) {
	return (
		<SectionCard title="認証アプリ（TOTP）">
			<LabelValueList
				items={[
					{ label: "状態", value: "有効" },
					{ label: "予備のコード", value: `${backupCodesRemaining} 件` },
				]}
			/>
		</SectionCard>
	);
}
