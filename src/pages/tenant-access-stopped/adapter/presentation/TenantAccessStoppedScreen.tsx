import InAppLink from "../../../../adapter/presentation/InAppLink";
import {
	Alert,
	Badge,
	Button,
	Card,
	LabelValueList,
} from "../../../../components/ui";
import { PERMISSION_LABELS } from "../../../../domain/entity/Permission";
import type { TenantAccessStopKind } from "../../domain/TenantAccessStop";
import "./TenantAccessStoppedScreen.css";

const contactValue = `「${PERMISSION_LABELS.manageContract}」権限のある担当者`;

export default function TenantAccessStoppedScreen({
	kind,
	tenantName,
	deletionScheduledLabel,
	canManageContract,
	dataExportHref,
	planId,
	busy = false,
	errorMessage = null,
	onOpenPortal,
	onStartCheckout,
}: {
	kind: TenantAccessStopKind;
	tenantName: string;
	deletionScheduledLabel: string | null;
	canManageContract: boolean;
	dataExportHref: string;
	planId: string | null;
	busy?: boolean;
	errorMessage?: string | null;
	onOpenPortal?: () => void;
	onStartCheckout?: (planId: string) => void;
}) {
	const ended = kind === "ended";
	const retention = ended
		? deletionScheduledLabel === null
			? []
			: [{ label: "データの保持", value: `${deletionScheduledLabel}まで` }]
		: [{ label: "データ", value: "契約終了後90日保持" }];
	const contact = canManageContract
		? []
		: [
				{
					label: ended ? "再契約の依頼先" : "お支払いの依頼先",
					value: contactValue,
				},
			];
	return (
		<div className="access-stopped">
			<Card>
				<Badge tone="danger">{ended ? "契約終了" : "利用停止中"}</Badge>
				<h1>{ended ? "契約期間が終了しました" : "お支払いを確認できません"}</h1>
				{errorMessage !== null && <Alert>{errorMessage}</Alert>}
				<LabelValueList
					items={[
						{ label: "テナント", value: tenantName },
						{ label: "会議ボット", value: "参加停止" },
						...retention,
						...contact,
					]}
				/>
				<div className="access-stopped-actions">
					{ended && (
						<InAppLink href={dataExportHref}>データをエクスポート</InAppLink>
					)}
					{canManageContract && !ended && (
						<Button disabled={busy} onClick={onOpenPortal}>
							お支払い方法を確認
						</Button>
					)}
					{canManageContract && ended && planId !== null && (
						<Button disabled={busy} onClick={() => onStartCheckout?.(planId)}>
							再契約する
						</Button>
					)}
				</div>
			</Card>
		</div>
	);
}
