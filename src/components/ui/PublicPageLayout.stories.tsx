import {
	Button,
	LabelValueList,
	PageHeading,
	PublicPageLayout,
	SectionCard,
} from "./index";

const meta = { component: PublicPageLayout };
export default meta;
export const Narrow = {
	args: {
		productName: "Facilitator",
		width: "narrow",
		children: (
			<SectionCard title="料金">
				<LabelValueList
					items={[
						{ label: "会議時間", value: "30 時間/月" },
						{ label: "機能", value: "SSO、二要素認証、監査ログ、ロールと権限" },
					]}
				/>
				<Button>申込む</Button>
			</SectionCard>
		),
	},
};
export const Wide = {
	args: {
		productName: "Facilitator",
		width: "wide",
		children: (
			<>
				<PageHeading title="申込みの最終確認" />
				<SectionCard title="契約内容">
					<LabelValueList
						items={[
							{ label: "料金", value: "税込 1,100円、税抜価格 1,000円" },
							{ label: "支払いの方法", value: "クレジットカード、Stripe" },
							{
								label: "データの保持",
								value: "契約終了の90日後に削除、それまでエクスポート可",
							},
						]}
					/>
				</SectionCard>
			</>
		),
	},
};
