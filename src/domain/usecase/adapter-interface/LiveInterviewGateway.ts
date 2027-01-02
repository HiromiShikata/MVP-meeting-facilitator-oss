export type LiveInterviewOpened = { liveSessionId: string; answerSdp: string };

export type LiveControlEvent =
	| { type: "transcriptDelta"; speaker: "visitor" | "applicant"; text: string }
	| { type: "usageUpdated"; connectedSeconds: number }
	| {
			type: "toolCall";
			callId: string;
			name:
				| "listHumanInterviewSlots"
				| "reserveHumanInterview"
				| "refuseTranscript";
			startsAtIso: string | null;
	  }
	| { type: "closed" };

export interface LiveControlSocket {
	appendInstructions(text: string): void;
	sendToolResult(callId: string, output: string): void;
	closeSession(): void;
	detach(): void;
}

export interface LiveInterviewGateway {
	open(input: {
		offerSdp: string;
		instructions: string;
		voice: string;
	}): Promise<LiveInterviewOpened>;
	attachControl(
		liveSessionId: string,
		onEvent: (event: LiveControlEvent) => void,
	): Promise<LiveControlSocket>;
	closeSession(liveSessionId: string): Promise<void>;
}
