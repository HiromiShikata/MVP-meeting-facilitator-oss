import { useState } from "react";
import {
	formatJapaneseDate,
	formatSlashDateTime,
} from "../../../../adapter/presentation/formatJapaneseDate";
import InAppLink from "../../../../adapter/presentation/InAppLink";
import {
	Badge,
	type BadgeTone,
	Button,
	Card,
	LabelValueList,
	PageHeading,
	ProgressBar,
	SectionCard,
	SectionCardColumns,
	Table,
} from "../../../../components/ui";
import {
	type BillingContract,
	type BillingContractStatus,
	type BillingPayment,
	billingActionsOf,
	hoursLabel,
	nextRenewalIso,
	yenLabel,
} from "../../domain/BillingView";
import CancelConfirmDialog from "./CancelConfirmDialog";
import "./BillingContractPanel.css";

const statusBadge: Record<
	BillingContractStatus,
	{ label: string; tone: BadgeTone }
> = {
	active: { label: "契約中", tone: "success" },
	cancelScheduled: { label: "期間末で終了予定", tone: "success" },
	paymentFailed: { label: "支払い失敗", tone: "danger" },
	awaitingPayment: { label: "支払いの待ち", tone: "neutral" },
	ended: { label: "契約終了", tone: "danger" },
};

const dateOrDash = (iso: string | null) =>
	iso === null ? "—" : formatJapaneseDate(iso);

const nextRenewalLabel = (contract: BillingContract) => {
	if (contract.status === "cancelScheduled" || contract.status === "ended")
		return "更新なし";
	if (contract.status !== "active" || contract.currentPeriodEndIso === null)
		return "—";
	return formatJapaneseDate(nextRenewalIso(contract.currentPeriodEndIso));
};

export default function BillingContractPanel({
	contract,
	payments,
	dataExportHref,
	busy = false,
	onCancel,
	onWithdrawCancel,
	onOpenPortal,
	onStartCheckout,
}: {
	contract: BillingContract | null;
	payments: BillingPayment[];
	dataExportHref: string;
	busy?: boolean;
	onCancel: () => void;
	onWithdrawCancel: () => void;
	onOpenPortal: () => void;
	onStartCheckout: (planId: string) => void;
}) {
	const [confirmOpen, setConfirmOpen] = useState(false);
	const history = [...payments].sort((a, b) =>
		b.occurredAtIso.localeCompare(a.occurredAtIso),
	);
	const historyCard = history.length > 0 && (
		<div className="billing-history">
			<SectionCard title="支払い履歴">
				<Table>
					<thead>
						<tr>
							<th>日時</th>
							<th>金額（税込）</th>
							<th>結果</th>
						</tr>
					</thead>
					<tbody>
						{history.map((payment) => (
							<tr key={`${payment.stripeInvoiceId}-${payment.occurredAtIso}`}>
								<td>{formatSlashDateTime(payment.occurredAtIso)}</td>
								<td>{yenLabel(payment.amountIncludingTaxYen)}</td>
								<td>{payment.result === "succeeded" ? "成功" : "失敗"}</td>
							</tr>
						))}
					</tbody>
				</Table>
			</SectionCard>
		</div>
	);
	if (contract === null)
		return (
			<>
				<PageHeading title="契約と支払い" />
				<Card>
					<p>契約はありません</p>
				</Card>
				{historyCard}
			</>
		);
	const actions = {
		...billingActionsOf(contract.status),
		...(contract.status === "paymentFailed"
			? {
					cancel: contract.cancelRequestedAtIso === null,
					withdraw: contract.cancelRequestedAtIso !== null,
				}
			: {}),
	};
	const latestFailure = history.find((payment) => payment.result === "failed");
	const badge = statusBadge[contract.status];
	const periodStart = contract.currentPeriodStartIso;
	const periodEnd = contract.currentPeriodEndIso;
	const awaitingPaymentWithoutPlan =
		contract.status === "awaitingPayment" && contract.planId === "";
	return (
		<>
			<PageHeading
				title="契約と支払い"
				badge={<Badge tone={badge.tone}>{badge.label}</Badge>}
			/>
			{contract.status === "paymentFailed" && (
				<div className="billing-failure">
					<SectionCard title="支払いの失敗">
						<p>
							{latestFailure === undefined
								? "会議とボットが止まっています"
								: `${formatJapaneseDate(latestFailure.occurredAtIso)} 以降、会議とボットが止まっています`}
						</p>
					</SectionCard>
				</div>
			)}
			<SectionCard title="ご契約プラン">
				<LabelValueList
					stackOnNarrow
					items={[
						...(awaitingPaymentWithoutPlan
							? []
							: [
									{
										label: "月額",
										value: `${yenLabel(contract.monthlyAmountIncludingTaxYen)}（税込）`,
									},
									{
										label: "税抜価格",
										value: yenLabel(contract.monthlyAmountExcludingTaxYen),
									},
									{
										label: "会議時間",
										value: `${hoursLabel(contract.includedMeetingMinutes)} 時間 / 月`,
									},
								]),
						{
							label: "現在の契約期間",
							value:
								periodStart === null || periodEnd === null
									? "—"
									: `${formatJapaneseDate(periodStart)}〜${formatJapaneseDate(periodEnd)}`,
						},
					]}
				/>
			</SectionCard>
			<SectionCardColumns>
				{!awaitingPaymentWithoutPlan && (
					<SectionCard title="今月の利用状況">
						<ProgressBar
							label="会議時間の利用状況"
							value={contract.usedMeetingMinutes}
							max={contract.includedMeetingMinutes}
							valueText={`${hoursLabel(contract.usedMeetingMinutes)} / ${hoursLabel(contract.includedMeetingMinutes)} 時間`}
							remainingText={`残り ${hoursLabel(contract.remainingMeetingMinutes)} 時間`}
						/>
					</SectionCard>
				)}
				<SectionCard title="お支払い">
					<LabelValueList
						items={[
							{ label: "次回更新", value: nextRenewalLabel(contract) },
							...(actions.portal
								? [
										{
											label: "領収書",
											value:
												"領収書の確認とカード情報の変更はStripeのページで行います",
										},
									]
								: []),
						]}
					/>
				</SectionCard>
			</SectionCardColumns>
			<div className="billing-actions">
				{actions.portal && (
					<Button
						variant={
							contract.status === "paymentFailed" ? "primary" : "secondary"
						}
						disabled={busy}
						onClick={onOpenPortal}
					>
						支払い方法・領収書
					</Button>
				)}
				{actions.cancel && (
					<Button
						variant="danger-outline"
						disabled={busy}
						onClick={() => setConfirmOpen(true)}
					>
						解約する
					</Button>
				)}
				{actions.withdraw && (
					<Button
						variant="secondary"
						disabled={busy}
						onClick={onWithdrawCancel}
					>
						解約を取り消す
					</Button>
				)}
				{contract.status === "ended" && (
					<InAppLink href={dataExportHref}>データをエクスポート</InAppLink>
				)}
				{actions.checkout && (
					<Button
						disabled={busy}
						onClick={() => onStartCheckout(contract.planId)}
					>
						{contract.status === "ended" ? "再契約する" : "Stripe で支払う"}
					</Button>
				)}
			</div>
			{(contract.status === "cancelScheduled" ||
				contract.status === "ended" ||
				(contract.status === "paymentFailed" &&
					contract.cancelRequestedAtIso !== null)) && (
				<Card>
					{contract.status === "paymentFailed" && (
						<strong>期間末で終了予定</strong>
					)}
					<LabelValueList
						items={[
							{ label: "利用終了日", value: dateOrDash(periodEnd) },
							{
								label: "データ削除予定",
								value:
									contract.deletionScheduledAtIso === null
										? "利用終了の90日後"
										: formatJapaneseDate(contract.deletionScheduledAtIso),
							},
						]}
					/>
				</Card>
			)}
			{historyCard}
			<CancelConfirmDialog
				open={confirmOpen}
				periodEndLabel={dateOrDash(periodEnd)}
				onBack={() => setConfirmOpen(false)}
				onConfirm={() => {
					setConfirmOpen(false);
					onCancel();
				}}
			/>
		</>
	);
}
