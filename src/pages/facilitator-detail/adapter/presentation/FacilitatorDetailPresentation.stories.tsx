import FacilitatorDetailPresentation from "./FacilitatorDetailPresentation";
const facilitator = {
	id: "fac-1",
	tenantId: "tenant-1",
	name: "ファシリテーションボット",
	purpose: "進行と議事録",
	inviteEmail: "sales@facilitator.kakuu.example",
	voice: "marin",
	isDefault: false,
	iconKey: null,
	cameraImageKey: null,
	lines: [
		{
			sceneKey: "selfIntroduction" as const,
			text: "こんにちは、架空商事株式会社のファシリテーションボットです。",
			reading: { term: "架空商事", yomi: "かくうしょうじ" },
		},
	],
	facilitation: {
		opening: "",
		agendaHandOff: "",
		timeKeeping: "",
		closing: "",
		free: "",
	},
	joinCondition: "scheduled",
	joinTiming: "onTime",
	consentCriterion: "both",
};
export default { component: FacilitatorDetailPresentation };
export const Default = {
	args: {
		facilitator,
		facilitatorId: "fac-1",
		tab: "basic",
		onSave: () => {},
		onPreview: async () => undefined,
		onUpload: async () => "",
	},
};

export const LinesEmpty = {
	args: {
		facilitator: { ...facilitator, lines: [] },
		facilitatorId: "fac-1",
		tab: "lines",
		onSave: () => {},
		onPreview: async () => undefined,
		onUpload: async () => "",
	},
};

export const CameraImageError = {
	args: {
		facilitator,
		facilitatorId: "fac-1",
		tab: "basic",
		onSave: () => {},
		onPreview: async () => undefined,
		onUpload: async () => "",
		initialCameraImageError: "カメラの画像は PNG か JPEG にしてください",
	},
};
