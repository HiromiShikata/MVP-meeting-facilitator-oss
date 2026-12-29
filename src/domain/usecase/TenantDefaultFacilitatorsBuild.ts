import type { MeetingFacilitator } from "../entity/MeetingFacilitator";
import { FacilitatorDefaultLinesCreate } from "./FacilitatorDefaultLinesCreate";
export function TenantDefaultFacilitatorsBuild(input: {
	tenantId: string;
	slug: string;
	companyName: string;
	botAddress?: string;
	neutral: boolean;
}): MeetingFacilitator[] {
	const definitions: {
		id: string;
		name: string;
		purpose: string;
		facilitation: MeetingFacilitator["facilitation"];
	}[] = [
		{
			id: "sales",
			name: "ファシリテーションボット",
			purpose: "商談",
			facilitation: {
				opening: "挨拶と目的の確認",
				agendaHandOff: "相手の課題を伺う",
				timeKeeping: "終了の10分前に残り時間を伝え、5分前にまとめに入る",
				closing: "提案と次の一歩の確認",
				free: "相手の話を遮らない。価格の質問には答えず担当者に渡す",
			},
		},
		{
			id: "timekeeper",
			name: "タイムキーパー",
			purpose: "ディスカッションのタイムキーピング",
			facilitation: {
				opening: "冒頭に議題と時間配分を確認する",
				agendaHandOff: "議題ごとの残り時間を伝える",
				timeKeeping: "時間を超えたら次の議題へ渡す",
				closing: "",
				free: "",
			},
		},
		{
			id: "brainstorm",
			name: "ブレストファシリテーター",
			purpose: "ブレインストーミング",
			facilitation: {
				opening: "お題の確認",
				agendaHandOff: "批判しない発散",
				timeKeeping: "まとめる収束",
				closing: "次の行動",
				free: "",
			},
		},
	];
	const salesInviteEmail = input.neutral ? "" : input.botAddress;
	if (salesInviteEmail === undefined) throw new Error("MEETING_BOT_ADDRESS");
	return definitions.map(({ id, name, purpose, facilitation }) => ({
		id: `${input.tenantId}-${id}`,
		tenantId: input.tenantId,
		name,
		purpose,
		inviteEmail: input.neutral
			? ""
			: id === "sales"
				? salesInviteEmail
				: `${id}@facilitator.${input.slug}.com`,
		voice: "alloy",
		isDefault: id === "sales",
		iconKey: null,
		cameraImageKey: null,
		lines: FacilitatorDefaultLinesCreate(input.companyName, name),
		facilitation,
		joinCondition: "always",
		joinTiming: "atStart",
		consentCriterion: "oneExternalParticipant",
	}));
}
