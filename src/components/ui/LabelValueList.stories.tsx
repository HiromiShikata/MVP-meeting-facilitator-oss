import { LabelValueList } from "./index";

const meta = { component: LabelValueList };
export default meta;
export const Default = {
	args: {
		items: [
			{ label: "月額", value: "1,100円（税込）" },
			{ label: "会議時間", value: "30 時間 / 月" },
			{ label: "現在の契約期間", value: "2026年12月1日〜2026年12月31日" },
			{
				label: "役務の内容と分量",
				value: "会議ファシリテーション・30 時間 / 月、ユーザー数の上限なし",
			},
		],
	},
};
