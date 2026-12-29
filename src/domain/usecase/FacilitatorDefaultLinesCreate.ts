import type { FacilitatorLine } from "../entity/MeetingFacilitator";
export function FacilitatorDefaultLinesCreate(
	companyName: string,
	facilitatorName: string,
): FacilitatorLine[] {
	const rows: [FacilitatorLine["sceneKey"], string][] = [
		[
			"selfIntroduction",
			`こんにちは、${companyName}の${facilitatorName}です。`,
		],
		[
			"consentBoth",
			"議事録の作成のために録画と文字起こしを行って良いでしょうか？",
		],
		["consentTranscriptOnly", "では文字起こしはよろしいでしょうか？"],
		["grantedBoth", "ありがとうございます。では開始させていただきます。"],
		[
			"grantedTranscriptOnly",
			"ありがとうございます。では文字起こしだけ開始させていただきます。",
		],
		[
			"refusedBoth",
			"承知いたしました。録画も文字起こしもいたしません。それでは失礼いたします。",
		],
		["notHeard", "すみません、もう一度お伺いしてもよろしいでしょうか？"],
		[
			"stopRequested",
			"承知いたしました。録画と文字起こしを止めて、これまでの記録も削除いたします。",
		],
		["askedIfRobot", "はい、ロボットです。"],
		[
			"joinedLate",
			"途中から失礼いたします。この会議は議事録の作成のために録画と文字起こしを行っています。よろしいでしょうか？",
		],
		[
			"agendaConfirmation",
			"本日の進め方を確認させてください。最初に議題を確認し、終了の5分前からまとめに入ります。",
		],
		["timeRemaining", "残り10分です。"],
		[
			"wrapUp",
			"そろそろお時間なのでまとめに入りたいのですが、よろしいでしょうか？",
		],
		["closing", "本日はありがとうございました。これで失礼いたします。"],
	];
	return rows.map(([sceneKey, text]) => ({
		sceneKey,
		text,
		reading: null,
	}));
}
