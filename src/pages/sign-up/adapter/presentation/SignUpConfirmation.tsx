import InAppLink from "../../../../adapter/presentation/InAppLink";
import {
	Alert,
	Button,
	Checkbox,
	LabelValueList,
	PageHeading,
	SectionCard,
	LoadingStatus,
} from "../../../../components/ui";
import type { SignUpDocument, SignUpPlan } from "../../domain/SignUp";
import {
	formatSignUpVersion,
	formatSignUpYen,
	SIGN_UP_LOAD_ERROR_TEXT,
} from "./signUpText";
import "./SignUp.css";

export type SignUpConfirmationProps = {
	plan: SignUpPlan | null;
	documents: ReadonlyArray<SignUpDocument> | null;
	loadFailed: boolean;
	onRetryLoad: () => void;
	consented: boolean;
	onConsentChange: (consented: boolean) => void;
	payErrorMessage: string | null;
	tenantRefused: boolean;
	busy: boolean;
	onPay: () => void;
};

function contractRows(plan: SignUpPlan) {
	return [
		{
			label: "役務の内容と分量",
			value: `会議ファシリテーション・${plan.includedMeetingMinutes / 60} 時間 / 月、ユーザー数の上限なし`,
		},
		{
			label: "料金",
			value: `税込 ${formatSignUpYen(plan.monthlyAmountIncludingTaxYen)}、税抜価格 ${formatSignUpYen(plan.monthlyAmountExcludingTaxYen)}`,
		},
		{ label: "支払いの時期", value: "申込み時と毎月の更新日に前払い" },
		{ label: "支払いの方法", value: "クレジットカード、Stripe" },
		{ label: "提供の時期", value: "決済の完了後すぐ" },
		{ label: "契約期間と自動更新", value: "1か月・自動更新" },
		{
			label: "解約の方法と条件",
			value: "設定画面から申告、期間末まで利用可、返金なし",
		},
		{
			label: "データの保持",
			value: "契約終了の90日後に削除、それまでエクスポート可",
		},
	];
}

export default function SignUpConfirmation({
	plan,
	documents,
	loadFailed,
	onRetryLoad,
	consented,
	onConsentChange,
	payErrorMessage,
	tenantRefused,
	busy,
	onPay,
}: SignUpConfirmationProps) {
	const payDisabled = !consented || busy || plan === null || documents === null;
	return (
		<div className="sign-up-confirm-stack">
			<PageHeading title="申込みの最終確認" />
			<SectionCard title="契約内容">
				{plan !== null && (
					<LabelValueList items={contractRows(plan)} stackOnNarrow />
				)}
				{plan === null && !loadFailed && <LoadingStatus />}
			</SectionCard>
			<SectionCard title="規約・表示">
				{documents?.map((document) => (
					<p key={document.path} className="sign-up-document-row">
						<a href={document.path} target="_blank" rel="noopener noreferrer">
							{document.label}
						</a>
						<span>{formatSignUpVersion(document.effectiveFromIso)}</span>
					</p>
				))}
				<div className="sign-up-consent">
					<Checkbox
						id="sign-up-consent"
						disabled={documents === null || loadFailed}
						checked={consented}
						onCheckedChange={(checked) => onConsentChange(checked === true)}
					/>
					<label htmlFor="sign-up-consent" className="sign-up-consent-label">
						各文書に同意します
					</label>
				</div>
				{loadFailed && (
					<>
						<Alert>{SIGN_UP_LOAD_ERROR_TEXT}</Alert>
						<div>
							<Button type="button" variant="secondary" onClick={onRetryLoad}>
								再読み込み
							</Button>
						</div>
					</>
				)}
				{payErrorMessage !== null && <Alert>{payErrorMessage}</Alert>}
				{tenantRefused && (
					<div>
						<InAppLink href="/signup">申込み内容を直す</InAppLink>
					</div>
				)}
				<div>
					<Button type="button" disabled={payDisabled} onClick={onPay}>
						Stripe で支払う
					</Button>
				</div>
			</SectionCard>
		</div>
	);
}
