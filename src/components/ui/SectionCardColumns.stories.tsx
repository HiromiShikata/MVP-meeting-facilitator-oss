import {
	LabelValueList,
	ProgressBar,
	SectionCard,
	SectionCardColumns,
} from "./index";

const meta = { component: SectionCardColumns };
export default meta;
export const Default = {
	render: () => (
		<SectionCardColumns>
			<SectionCard title="今月の利用状況">
				<ProgressBar
					label="今月の会議時間"
					value={20.4}
					max={30}
					valueText="20.4 / 30 時間"
					remainingText="残り 9.6 時間"
				/>
			</SectionCard>
			<SectionCard title="お支払い">
				<LabelValueList
					items={[
						{ label: "方法", value: "Visa •••• 4242" },
						{ label: "次回更新", value: "2027年1月1日" },
					]}
				/>
			</SectionCard>
		</SectionCardColumns>
	),
};
