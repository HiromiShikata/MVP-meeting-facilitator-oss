import { describe, expect, it } from "vitest";
import { OpenAiLiveInterviewGateway } from "./OpenAiLiveInterviewGateway";

// Official control fields used here: session.input_transcript.delta, session.output_transcript.delta, session.usage.updated, session.instructions.append, session.close, response.output_item.done, item.type, item.name, item.call_id, item.arguments.
class FakeSocket {
	sent: string[] = [];
	onmessage: ((event: { data: string }) => void) | null = null;
	send(message: string) {
		this.sent.push(message);
	}
}
const jsonResponse = (status: number, body: unknown) => ({
	ok: status >= 200 && status < 300,
	status,
	json: async () => body,
});

describe("OpenAiLiveInterviewGateway", () => {
	it("opens a delegated WebRTC live session and reads its id and SDP", async () => {
		const calls: unknown[] = [];
		const gateway = new OpenAiLiveInterviewGateway({
			baseUrl: "https://fictional.example",
			apiKey: "fictional-key",
			fetchImpl: async (...args) => {
				calls.push(args);
				return jsonResponse(200, {
					session: { id: "live-fictional" },
					transport: { sdp: "answer-fictional" },
				}) as Response;
			},
		});
		await expect(
			gateway.open({
				offerSdp: "offer-fictional",
				instructions: "Instructions",
				voice: "alloy",
			}),
		).resolves.toEqual({
			liveSessionId: "live-fictional",
			answerSdp: "answer-fictional",
		});
		expect(calls).toEqual([
			[
				"https://fictional.example/v1/live/sessions",
				{
					method: "POST",
					headers: {
						Authorization: "Bearer fictional-key",
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						model: "gpt-live-1.2",
						delegation: { type: "client" },
						transport: { type: "webrtc", sdp: "offer-fictional" },
						instructions: "Instructions",
						voice: "alloy",
					}),
				},
			],
		]);
	});
	it("throws when the open response is unsuccessful or missing fields", async () => {
		for (const body of [
			{ session: {}, transport: { sdp: "answer" } },
			{ session: { id: "live" }, transport: {} },
		]) {
			const gateway = new OpenAiLiveInterviewGateway({
				baseUrl: "https://fictional.example",
				apiKey: "fictional-key",
				fetchImpl: async () => jsonResponse(200, body) as Response,
			});
			await expect(
				gateway.open({
					offerSdp: "offer",
					instructions: "instructions",
					voice: "alloy",
				}),
			).rejects.toThrow();
		}
		const gateway = new OpenAiLiveInterviewGateway({
			baseUrl: "https://fictional.example",
			apiKey: "fictional-key",
			fetchImpl: async () => jsonResponse(502, {}) as Response,
		});
		await expect(
			gateway.open({
				offerSdp: "offer",
				instructions: "instructions",
				voice: "alloy",
			}),
		).rejects.toThrow();
	});
	it("attaches a sideband socket and maps control events", async () => {
		const socket = new FakeSocket();
		const gateway = new OpenAiLiveInterviewGateway({
			baseUrl: "https://fictional.example",
			apiKey: "fictional-key",
			openSocket: async (url, key) => {
				expect(url).toBe(
					"wss://fictional.example/v1/live/sessions/live-fictional/attach",
				);
				expect(key).toBe("fictional-key");
				return socket as never;
			},
		});
		const events: unknown[] = [];
		await gateway.attachControl("live-fictional", (event) =>
			events.push(event),
		);
		socket.onmessage?.({
			data: JSON.stringify({
				type: "session.input_transcript.delta",
				delta: "hello",
			}),
		});
		socket.onmessage?.({
			data: JSON.stringify({
				type: "session.output_transcript.delta",
				delta: "answer",
			}),
		});
		socket.onmessage?.({
			data: JSON.stringify({
				type: "session.usage.updated",
				usage: { connected_seconds: 42 },
			}),
		});
		socket.onmessage?.({
			data: JSON.stringify({
				type: "response.output_item.done",
				item: {
					type: "function_call",
					call_id: "call-fictional",
					name: "listHumanInterviewSlots",
					arguments: JSON.stringify({}),
				},
			}),
		});
		socket.onmessage?.({ data: JSON.stringify({ type: "session.closed" }) });
		expect(events).toEqual([
			{ type: "transcriptDelta", speaker: "visitor", text: "hello" },
			{ type: "transcriptDelta", speaker: "applicant", text: "answer" },
			{ type: "usageUpdated", connectedSeconds: 42 },
			{
				type: "toolCall",
				callId: "call-fictional",
				name: "listHumanInterviewSlots",
				startsAtIso: null,
			},
			{ type: "closed" },
		]);
	});
	it("sends documented control messages", async () => {
		const socket = new FakeSocket();
		const gateway = new OpenAiLiveInterviewGateway({
			baseUrl: "https://fictional.example",
			apiKey: "fictional-key",
			openSocket: async () => socket as never,
		});
		const control = await gateway.attachControl(
			"live-fictional",
			() => undefined,
		);
		control.appendInstructions("Summarize now");
		control.sendToolResult("call-fictional", JSON.stringify({ ok: true }));
		control.closeSession();
		control.detach();
		expect(socket.sent).toEqual([
			JSON.stringify({
				type: "session.instructions.append",
				instructions: "Summarize now",
			}),
			JSON.stringify({
				type: "conversation.item.create",
				item: {
					type: "function_call_output",
					call_id: "call-fictional",
					output: JSON.stringify({ ok: true }),
				},
			}),
			JSON.stringify({ type: "session.close" }),
		]);
	});
});
