import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	LabelValueList,
} from "../../../../components/ui";

export default function CancelConfirmDialog({
	open,
	periodEndLabel,
	onConfirm,
	onBack,
}: {
	open: boolean;
	periodEndLabel: string;
	onConfirm: () => void;
	onBack: () => void;
}) {
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!next) onBack();
			}}
		>
			<DialogContent>
				<DialogTitle>契約を解約しますか</DialogTitle>
				<DialogDescription>
					自動更新を停止します。期間末まで利用できます。返金はありません。
				</DialogDescription>
				<LabelValueList
					items={[
						{ label: "利用できる期限", value: `${periodEndLabel}まで` },
						{ label: "データの削除", value: "利用終了の90日後" },
					]}
				/>
				<div className="dialog-actions">
					<Button variant="danger-outline" onClick={onConfirm}>
						解約を確定
					</Button>
					<Button variant="secondary" onClick={onBack}>
						戻る
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
