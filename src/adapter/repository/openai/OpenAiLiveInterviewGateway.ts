import type {
	LiveControlEvent,
	LiveControlSocket,
	LiveInterviewGateway,
} from "../../../domain/usecase/adapter-interface/LiveInterviewGateway";

export type ControlWebSocketLike = {
	send(message: string): void;
	onmessage: ((event: { data: string }) => void) | null;
	close?: () => void;
};

export class OpenAiLiveInterviewGateway implements LiveInterviewGateway {
	private readonly baseUrl: string;
	private readonly apiKey: string;
	private readonly fetchImpl: typeof fetch;
	private readonly openSocket: (
		url: string,
		apiKey: string,
	) => Promise<ControlWebSocketLike>;

	constructor(input: {
		baseUrl: string;
		apiKey: string;
		fetchImpl?: typeof fetch;
		openSocket?: (url: string, apiKey: string) => Promise<ControlWebSocketLike>;
	}) {
		this.baseUrl = input.baseUrl.replace(/\/$/, "");
		this.apiKey = input.apiKey;
		this.fetchImpl = input.fetchImpl ?? fetch;
		this.openSocket =
			input.openSocket ??
			(async (url, apiKey) => {
				const WebSocketConstructor = (
					globalThis as unknown as {
						WebSocket?: new (
							url: string,
							protocols?: string | string[],
						) => ControlWebSocketLike;
					}
				).WebSocket;
				if (!WebSocketConstructor) throw new Error("WebSocket is unavailable");
				return new WebSocketConstructor(url, [
					`openai-insecure-api-key.${apiKey}`,
					"openai-beta.realtime-v1",
				]);
			});
	}

	async open(input: { offerSdp: string; instructions: string; voice: string }) {
		const response = await this.fetchImpl(`${this.baseUrl}/v1/live/sessions`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${this.apiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				model: "gpt-live-1.2",
				delegation: { type: "client" },
				transport: { type: "webrtc", sdp: input.offerSdp },
				instructions: input.instructions,
				voice: input.voice,
			}),
		});
		if (!response.ok)
			throw new Error(`OpenAI live session request failed: ${response.status}`);
		const body = (await response.json()) as {
			session?: { id?: unknown };
			transport?: { sdp?: unknown };
		};
		if (
			typeof body.session?.id !== "string" ||
			typeof body.transport?.sdp !== "string"
		)
			throw new Error("OpenAI live session response is invalid");
		return { liveSessionId: body.session.id, answerSdp: body.transport.sdp };
	}

	async attachControl(
		liveSessionId: string,
		onEvent: (event: LiveControlEvent) => void,
	): Promise<LiveControlSocket> {
		const socket = await this.openSocket(
			`${this.baseUrl.replace(/^https:/, "wss:").replace(/^http:/, "ws:")}/v1/live/sessions/${liveSessionId}/attach`,
			this.apiKey,
		);
		socket.onmessage = (event) => {
			const message = JSON.parse(event.data) as Record<string, unknown>;
			const type = message.type;
			if (
				type === "session.input_transcript.delta" &&
				typeof message.delta === "string"
			)
				onEvent({
					type: "transcriptDelta",
					speaker: "visitor",
					text: message.delta,
				});
			else if (
				type === "session.output_transcript.delta" &&
				typeof message.delta === "string"
			)
				onEvent({
					type: "transcriptDelta",
					speaker: "applicant",
					text: message.delta,
				});
			else if (type === "session.usage.updated") {
				const usage = message.usage as
					| { connected_seconds?: unknown }
					| undefined;
				if (typeof usage?.connected_seconds === "number")
					onEvent({
						type: "usageUpdated",
						connectedSeconds: usage.connected_seconds,
					});
			} else if (type === "response.output_item.done") {
				const item = message.item as
					| {
							type?: unknown;
							name?: unknown;
							call_id?: unknown;
							arguments?: unknown;
					  }
					| undefined;
				if (
					item?.type === "function_call" &&
					typeof item.name === "string" &&
					typeof item.call_id === "string" &&
					(item.name === "listHumanInterviewSlots" ||
						item.name === "reserveHumanInterview" ||
						item.name === "refuseTranscript")
				) {
					let startsAtIso: string | null = null;
					if (
						item.name === "reserveHumanInterview" &&
						typeof item.arguments === "string"
					) {
						try {
							startsAtIso =
								typeof (JSON.parse(item.arguments) as { startsAtIso?: unknown })
									.startsAtIso === "string"
									? (JSON.parse(item.arguments) as { startsAtIso: string })
											.startsAtIso
									: null;
						} catch {
							startsAtIso = null;
						}
					}
					onEvent({
						type: "toolCall",
						callId: item.call_id,
						name: item.name,
						startsAtIso,
					});
				}
			} else if (type === "session.closed") onEvent({ type: "closed" });
		};
		return {
			appendInstructions: (text) =>
				socket.send(
					JSON.stringify({
						type: "session.instructions.append",
						instructions: text,
					}),
				),
			sendToolResult: (callId, output) =>
				socket.send(
					JSON.stringify({
						type: "conversation.item.create",
						item: { type: "function_call_output", call_id: callId, output },
					}),
				),
			closeSession: () =>
				socket.send(JSON.stringify({ type: "session.close" })),
			detach: () => socket.close?.(),
		};
	}

	async closeSession(liveSessionId: string): Promise<void> {
		const response = await this.fetchImpl(
			`${this.baseUrl}/v1/live/sessions/${liveSessionId}`,
			{ method: "DELETE", headers: { Authorization: `Bearer ${this.apiKey}` } },
		);
		if (!response.ok)
			throw new Error(`OpenAI live session close failed: ${response.status}`);
	}
}
