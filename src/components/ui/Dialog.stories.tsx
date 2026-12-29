import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "./index";

const meta = { component: DialogContent };
export default meta;
export const Default = {
	render: () => (
		<Dialog open>
			<DialogContent>
				<DialogTitle>契約を解約しますか</DialogTitle>
				<DialogDescription>
					自動更新を停止します。期間末まで利用できます。返金はありません。
				</DialogDescription>
				<div className="actions">
					<Button variant="danger-outline">解約を確定</Button>
					<Button variant="secondary">戻る</Button>
				</div>
			</DialogContent>
		</Dialog>
	),
};
