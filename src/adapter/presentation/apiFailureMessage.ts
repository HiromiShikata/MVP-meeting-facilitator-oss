import { ApiError } from "../repository/http/apiRequest";

const messageByCode: Record<string, string> = {
	invalidCredentials: "ログインし直してください",
	forbidden: "この操作の権限がありません",
	termsNotAgreed: "利用規約への同意が必要です",
	signUpNotAccepted: "現在、新規のお申し込みを受け付けていません。",
	invalidPlan: "このプランは申し込めません",
	contractExists: "すでに契約があります",
	checkoutInProgress:
		"お支払いの手続きを準備中です。しばらくしてから、もう一度お試しください",
	checkoutPaymentConfirming:
		"お支払いを確認しています。確認が終わるまでお待ちください",
	contractNotCancellable: "この契約は解約できません",
	cancellationNotScheduled: "解約の予定はありません",
	noCustomer: "支払い情報が登録されていません",
	notFound: "対象が見つかりません",
	exportNotReady: "エクスポートが完了していません",
	exportExpired: "ダウンロード期限が切れています",
	tenantAwaitingPayment: "お支払いが完了していないため利用できません",
	tenantPaymentFailed: "お支払いを確認できないため利用停止中です",
	tenantEnded: "契約が終了しているため利用できません",
};

export const apiFailureMessage = (failure: unknown) => {
	if (!(failure instanceof ApiError)) return "通信できませんでした";
	const known = failure.code === null ? null : messageByCode[failure.code];
	if (known) return known;
	if (failure.status === 401) return messageByCode.invalidCredentials;
	if (failure.status === 403) return messageByCode.forbidden;
	return `サーバーエラー（${failure.status}）`;
};
