export type FacilitatorLineSceneKey =
	| "selfIntroduction"
	| "consentBoth"
	| "consentTranscriptOnly"
	| "grantedBoth"
	| "grantedTranscriptOnly"
	| "refusedBoth"
	| "notHeard"
	| "stopRequested"
	| "askedIfRobot"
	| "joinedLate"
	| "agendaConfirmation"
	| "timeRemaining"
	| "wrapUp"
	| "closing";
export type FacilitatorLine = {
	sceneKey: FacilitatorLineSceneKey;
	text: string;
	reading: { term: string; yomi: string } | null;
};
export type MeetingFacilitator = {
	id: string;
	tenantId: string;
	name: string;
	purpose: string;
	inviteEmail: string;
	voice: string;
	isDefault: boolean;
	iconKey: string | null;
	cameraImageKey: string | null;
	lines: FacilitatorLine[];
	facilitation: {
		opening: string;
		agendaHandOff: string;
		timeKeeping: string;
		closing: string;
		free: string;
	};
	joinCondition: string;
	joinTiming: string;
	consentCriterion: string;
};
