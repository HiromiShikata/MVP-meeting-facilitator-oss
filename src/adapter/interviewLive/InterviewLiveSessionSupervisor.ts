import type {
	LiveControlEvent,
	LiveControlSocket,
	LiveInterviewGateway,
} from "../../domain/usecase/adapter-interface/LiveInterviewGateway";
import type { HumanInterviewScheduler } from "../../domain/usecase/adapter-interface/HumanInterviewScheduler";
import type { InterviewLiveTranscriptSink } from "../../domain/usecase/adapter-interface/InterviewLiveTranscriptSink";

export const LIVE_TOTAL_LIMIT_SECONDS = 1800;
export const LIVE_CUE_BEFORE_END_SECONDS = 180;
export const LIVE_HEARTBEAT_TIMEOUT_MS = 60000;
export const LIVE_ALARM_INTERVAL_MS = 15000;
export const LIVE_HARD_END_MS_AFTER_START = 40 * 60 * 1000;

export type LiveSessionStorage = {
	get<T>(key: string): Promise<T | undefined>;
	put<T>(key: string, value: T): Promise<void>;
	setAlarm(epochMs: number): Promise<void>;
};

export type InterviewLiveSessionSupervisorDeps = {
	storage: LiveSessionStorage;
	gateway: LiveInterviewGateway;
	transcripts: InterviewLiveTranscriptSink;
	humanInterviews: HumanInterviewScheduler;
	now: () => number;
	interview: {
		bookingId: string;
		startsAtIso: string;
		applicantInstructions: string;
		voice: string;
	};
	costLimitUsd: number;
	costPerMinuteUsd: number;
};

export type InterviewLiveSessionErrorCode =
	"alreadyConnected" | "noTimeLeft" | "upstreamFailure";

export class InterviewLiveSessionError extends Error {
	readonly code: InterviewLiveSessionErrorCode;
	constructor(code: InterviewLiveSessionErrorCode) {
		super(code);
		this.name = "InterviewLiveSessionError";
		this.code = code;
	}
}

type SessionState = "ready" | "inProgress" | "ended" | "closed";
type StoredSession = {
	state: SessionState;
	connectedSeconds: number;
	usageSeconds: number;
	connectedAtMs: number | null;
	sessionStartedAtMs: number | null;
	lastHeartbeatMs: number | null;
	liveSessionId: string | null;
	cueSent: boolean;
	priorLines: {
		speaker: "visitor" | "applicant";
		text: string;
		spokenAtIso: string;
	}[];
};

const sessionKey = "interview-live-session";
const defaultSession = (): StoredSession => ({
	state: "ready",
	connectedSeconds: 0,
	usageSeconds: 0,
	connectedAtMs: null,
	sessionStartedAtMs: null,
	lastHeartbeatMs: null,
	liveSessionId: null,
	cueSent: false,
	priorLines: [],
});

export class InterviewLiveSessionSupervisor {
	private socket: LiveControlSocket | null = null;
	private currentLine: {
		speaker: "visitor" | "applicant";
		text: string;
		spokenAtIso: string;
	} | null = null;
	private usageReportedSeconds = 0;
	private transcriptFlushes: Promise<void>[] = [];

	constructor(private readonly deps: InterviewLiveSessionSupervisorDeps) {}

	async openConnection(offerSdp: string) {
		const state = await this.readSession();
		if (this.socket) throw new InterviewLiveSessionError("alreadyConnected");
		const remainingSeconds = this.remainingSeconds(state);
		if (remainingSeconds <= 0)
			throw new InterviewLiveSessionError("noTimeLeft");
		const instructions = this.instructions(state);
		let opened: { liveSessionId: string; answerSdp: string };
		try {
			opened = await this.deps.gateway.open({
				offerSdp,
				instructions,
				voice: this.deps.interview.voice,
			});
		} catch (error) {
			this.log(error);
			throw new InterviewLiveSessionError("upstreamFailure");
		}
		try {
			this.socket = await this.deps.gateway.attachControl(
				opened.liveSessionId,
				(event) => void this.handleEvent(event),
			);
		} catch (error) {
			this.log(error);
			try {
				await this.deps.gateway.closeSession(opened.liveSessionId);
			} catch (closeError) {
				this.log(closeError);
			}
			throw new InterviewLiveSessionError("upstreamFailure");
		}
		const nowMs = this.deps.now();
		await this.writeSession({
			...state,
			state: "inProgress",
			connectedAtMs: nowMs,
			sessionStartedAtMs: state.sessionStartedAtMs ?? nowMs,
			lastHeartbeatMs: nowMs,
			liveSessionId: opened.liveSessionId,
		});
		await this.deps.storage.setAlarm(nowMs + LIVE_ALARM_INTERVAL_MS);
		return { answerSdp: opened.answerSdp, remainingSeconds };
	}

	async heartbeat() {
		const state = await this.readSession();
		if (this.socket) {
			state.lastHeartbeatMs = this.deps.now();
			await this.writeSession(state);
		}
		return {
			remainingSeconds: this.remainingSeconds(state),
			state: state.state,
		};
	}

	async finish(): Promise<{ state: "ended" }> {
		await this.flushTranscript();
		if (this.socket) {
			this.socket.closeSession();
			this.socket = null;
		}
		const state = await this.readSession();
		await this.writeSession({
			...state,
			state: "ended",
			connectedAtMs: null,
			liveSessionId: null,
		});
		return { state: "ended" };
	}

	async alarm(): Promise<void> {
		const state = await this.readSession();
		const remainingSeconds = this.remainingSeconds(state);
		if (remainingSeconds <= 0 && this.socket) {
			await this.finish();
			return;
		}
		if (
			this.socket &&
			remainingSeconds <= LIVE_CUE_BEFORE_END_SECONDS &&
			!state.cueSent
		) {
			this.socket.appendInstructions(
				"Please summarize the interview before the session ends.",
			);
			await this.writeSession({ ...state, cueSent: true });
		}
		if (
			this.socket &&
			state.lastHeartbeatMs !== null &&
			this.deps.now() - state.lastHeartbeatMs >= LIVE_HEARTBEAT_TIMEOUT_MS
		) {
			await this.flushTranscript();
			this.socket.closeSession();
			this.socket.detach();
			this.socket = null;
			const elapsed = this.connectedElapsed(state);
			const latestState = await this.readSession();
			await this.writeSession({
				...latestState,
				connectedSeconds: Math.max(latestState.connectedSeconds, elapsed),
				connectedAtMs: null,
				liveSessionId: null,
			});
			await this.armNextCheck();
			return;
		}
		await this.armNextCheck();
	}

	async listHumanInterviewSlots(): Promise<string[]> {
		return (await this.deps.humanInterviews.listOpenSlots()).slice(0, 3);
	}

	async reserveHumanInterview(
		startsAtIso: string,
	): Promise<{ reserved: boolean }> {
		const result = await this.deps.humanInterviews.reserve({
			bookingId: this.deps.interview.bookingId,
			startsAtIso,
		});
		return { reserved: result !== "taken" };
	}

	async refuseTranscript(): Promise<void> {
		await this.deps.transcripts.refuse();
	}

	private async handleEvent(event: LiveControlEvent): Promise<void> {
		if (event.type === "transcriptDelta") {
			if (this.currentLine && this.currentLine.speaker !== event.speaker) {
				const previousLine = this.currentLine;
				this.currentLine = null;
				this.transcriptFlushes.push(this.flushLine(previousLine));
			}
			if (!this.currentLine)
				this.currentLine = {
					speaker: event.speaker,
					text: event.text,
					spokenAtIso: new Date(this.deps.now()).toISOString(),
				};
			else this.currentLine.text += event.text;
			return;
		}
		if (event.type === "usageUpdated") {
			this.usageReportedSeconds = Math.max(
				this.usageReportedSeconds,
				event.connectedSeconds,
			);
			const state = await this.readSession();
			await this.writeSession({
				...state,
				usageSeconds: Math.max(state.usageSeconds, event.connectedSeconds),
			});
			return;
		}
		if (event.type === "closed") {
			await this.flushTranscript();
			this.socket = null;
			const state = await this.readSession();
			await this.writeSession({
				...state,
				connectedSeconds: Math.max(
					state.connectedSeconds,
					this.connectedElapsed(state),
				),
				connectedAtMs: null,
				liveSessionId: null,
			});
			return;
		}
		if (event.name === "listHumanInterviewSlots") {
			try {
				this.socket?.sendToolResult(
					event.callId,
					JSON.stringify(await this.listHumanInterviewSlots()),
				);
			} catch (error) {
				this.log(error);
				this.socket?.sendToolResult(
					event.callId,
					JSON.stringify({ failure: true }),
				);
			}
			return;
		}
		if (event.name === "reserveHumanInterview") {
			this.deps.humanInterviews
				.reserve({
					bookingId: this.deps.interview.bookingId,
					startsAtIso: event.startsAtIso ?? "",
				})
				.then(
					(result) =>
						this.socket?.sendToolResult(
							event.callId,
							result === "taken"
								? JSON.stringify({ reserved: false, message: "not reserved" })
								: JSON.stringify({
										reserved: true,
										startsAtIso: result.startsAtIso,
									}),
						),
					(error) => {
						this.log(error);
						this.socket?.sendToolResult(
							event.callId,
							JSON.stringify({ reserved: false, message: "not reserved" }),
						);
					},
				);
			return;
		}
		try {
			await this.deps.transcripts.refuse();
			this.socket?.sendToolResult(
				event.callId,
				JSON.stringify({ refused: true }),
			);
		} catch (error) {
			this.log(error);
			this.socket?.sendToolResult(event.callId, "not refused");
		}
	}

	private async flushTranscript(): Promise<void> {
		if (!this.currentLine) return;
		const line = this.currentLine;
		this.currentLine = null;
		await this.flushLine(line);
		await Promise.all(this.transcriptFlushes);
		this.transcriptFlushes = [];
	}

	private async flushLine(line: {
		speaker: "visitor" | "applicant";
		text: string;
		spokenAtIso: string;
	}): Promise<void> {
		await this.deps.transcripts.append([line]);
		const state = await this.readSession();
		await this.writeSession({
			...state,
			priorLines: [...state.priorLines, line],
		});
	}

	private async readSession(): Promise<StoredSession> {
		const state =
			(await this.deps.storage.get<StoredSession>(sessionKey)) ??
			defaultSession();
		if (state.connectedSeconds === 0) {
			const legacyConnectedSeconds =
				await this.deps.storage.get<number>("connectedSeconds");
			if (typeof legacyConnectedSeconds === "number")
				state.connectedSeconds = legacyConnectedSeconds;
		}
		this.usageReportedSeconds = Math.max(
			this.usageReportedSeconds,
			state.usageSeconds,
		);
		return state;
	}

	private async writeSession(state: StoredSession): Promise<void> {
		await this.deps.storage.put(sessionKey, state);
	}

	private connectedElapsed(state: StoredSession): number {
		return state.connectedAtMs === null
			? state.connectedSeconds
			: state.connectedSeconds +
					Math.max(0, (this.deps.now() - state.connectedAtMs) / 1000);
	}

	private remainingSeconds(state: StoredSession): number {
		const costLimitSeconds =
			(this.deps.costLimitUsd / this.deps.costPerMinuteUsd) * 60;
		const usedSeconds = Math.max(
			state.usageSeconds,
			this.usageReportedSeconds,
			this.connectedElapsed(state),
		);
		const startMs = state.sessionStartedAtMs ?? this.deps.now();
		return Math.max(
			0,
			Math.floor(
				Math.min(
					LIVE_TOTAL_LIMIT_SECONDS - usedSeconds,
					costLimitSeconds - usedSeconds,
					(startMs + LIVE_HARD_END_MS_AFTER_START - this.deps.now()) / 1000,
				),
			),
		);
	}

	private instructions(state: StoredSession): string {
		if (state.priorLines.length === 0)
			return this.deps.interview.applicantInstructions;
		return `${this.deps.interview.applicantInstructions}\nPrior conversation:\n${state.priorLines.map((line) => `${line.speaker}: ${line.text}`).join("\n")}`;
	}

	private async armNextCheck(): Promise<void> {
		await this.deps.storage.setAlarm(this.deps.now() + LIVE_ALARM_INTERVAL_MS);
	}

	private log(error: unknown): void {
		console.error(
			this.deps.interview.bookingId,
			error instanceof Error ? error.message : "live interview failure",
		);
	}
}
