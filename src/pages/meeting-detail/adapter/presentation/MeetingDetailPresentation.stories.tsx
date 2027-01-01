import MeetingDetailPresentation from "./MeetingDetailPresentation";

const meta = { component: MeetingDetailPresentation };
export default meta;
export const Default = {
	args: {
		meeting: {
			title: "社内の試験の会議",
			startsAt: "2026-12-25T20:49:50Z",
			endsAt: "2026-12-25T20:54:50Z",
			statusLabel: "完了（録画と文字起こし）",
			participantCount: 2,
		},
		minutes: {
			version: 1,
			state: "draft" as const,
			content: {
				summary: ["社内の試験を実施しました。"],
				decisions: ["録画と文字起こしを許可しました。"],
				openItems: [],
				nextActions: ["記録を確認します。"],
			},
		},
		transcript: [
			{
				spokenAt: "2026-12-25T20:50:00Z",
				speaker: "白石美咲",
				text: "テストを始めます。",
			},
		],
		consents: [],
		canEditMinutes: true,
		canDelete: true,
		onSave: () => {},
		onDraft: () => {},
		onDelete: () => {},
	},
};

export const CameraImageFetchFailed = {
	args: {
		...Default.args,
		cameraImageUnavailableReason: "fetchFailed" as const,
	},
};

export const CameraImageUnsupportedFormat = {
	args: {
		...Default.args,
		cameraImageUnavailableReason: "unsupportedFormat" as const,
	},
};

export const BotNotJoinedIncludedMinutesReached = {
	args: {
		...Default.args,
		botFailureReason: "includedMeetingMinutesReached" as const,
	},
};
