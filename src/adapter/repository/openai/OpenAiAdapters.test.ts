import { describe, expect, it, vi } from "vitest";
import { OpenAiMinutesDraftGenerator } from "./OpenAiMinutesDraftGenerator";
import { OpenAiLiveVoiceSessionRelay } from "./OpenAiLiveVoiceSessionRelay";

describe("OpenAI adapters", () => {
	it("sends the minutes JSON-schema request and maps the structured output", async () => {
		const fetchImpl = vi.fn(
			async (_input: RequestInfo | URL, init?: RequestInit) => {
				expect(init?.method).toBe("POST");
				const body = JSON.parse(String(init?.body));
				expect(body.model).toBe("gpt-6.2-sol");
				expect(body.text.format.type).toBe("json_schema");
				return new Response(
					JSON.stringify({
						output: [
							{
								content: [
									{
										type: "output_text",
										text: JSON.stringify({
											summary: ["確認"],
											decisions: [],
											openItems: [],
											nextActions: [],
										}),
									},
								],
							},
						],
					}),
					{ status: 200 },
				);
			},
		);
		await expect(
			new OpenAiMinutesDraftGenerator("key", fetchImpl).generate({
				meetingTitle: "社内の試験の会議",
				lines: [],
			}),
		).resolves.toEqual({
			summary: ["確認"],
			decisions: [],
			openItems: [],
			nextActions: [],
		});
		expect(fetchImpl).toHaveBeenCalledOnce();
	});

	it("sends the meeting title and transcript lines to the authorized responses endpoint", async () => {
		const fetchImpl = vi.fn(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				new Response(
					JSON.stringify({
						output: [{ content: [{ type: "output_text", text: "{}" }] }],
					}),
					{ status: 200 },
				),
		);
		await new OpenAiMinutesDraftGenerator("key", fetchImpl).generate({
			meetingTitle: "社内の試験の会議",
			lines: [
				{
					meetingId: "meeting-1",
					sequence: 1,
					spokenAt: "2026-01-01T00:00:00.000Z",
					speaker: "架空太郎",
					text: "始めます",
				},
				{
					meetingId: "meeting-1",
					sequence: 2,
					spokenAt: "2026-01-01T00:00:01.000Z",
					speaker: null,
					text: "はい",
				},
			],
		});
		const [url, init] = fetchImpl.mock.calls[0];
		expect(String(url)).toBe("https://api.openai.com/v1/responses");
		expect(init?.headers).toEqual({
			authorization: "Bearer key",
			"content-type": "application/json",
		});
		const body = JSON.parse(String(init?.body));
		expect(body.input).toBe(
			"会議: 社内の試験の会議\n架空太郎: 始めます\n: はい",
		);
		expect(body.text.format.name).toBe("meeting_minutes");
		expect(body.text.format.schema.required).toEqual([
			"summary",
			"decisions",
			"openItems",
			"nextActions",
		]);
	});

	it.each([
		{ status: 500, body: "{}", message: "OpenAI request failed: 500" },
		{ status: 200, body: '{"output":[]}', message: "OpenAI output missing" },
	])(
		"rejects a minutes response with $message",
		async ({ status, body, message }) => {
			const fetchImpl = vi.fn(async () => new Response(body, { status }));
			await expect(
				new OpenAiMinutesDraftGenerator("key", fetchImpl).generate({
					meetingTitle: "会議",
					lines: [],
				}),
			).rejects.toThrow(message);
		},
	);

	it.each([null, "bad"])(
		"does not call OpenAI for missing or non-success configuration: %s",
		async (apiKey) => {
			const fetchImpl = vi.fn();
			await expect(
				new OpenAiMinutesDraftGenerator(apiKey, fetchImpl).generate({
					meetingTitle: "会議",
					lines: [],
				}),
			).rejects.toThrow();
			expect(fetchImpl).not.toHaveBeenCalled();
		},
	);

	it("uses the GPT Live request shape and maps answer SDP", async () => {
		const fetchImpl = vi.fn(
			async (_input: RequestInfo | URL, init?: RequestInit) => {
				expect(String(_input)).toBe("https://api.openai.com/v1/live/sessions");
				expect(init?.method).toBe("POST");
				expect(init?.headers).toEqual({
					Authorization: "Bearer key",
					"Content-Type": "application/json",
				});
				const body = JSON.parse(String(init?.body));
				expect(body).toEqual({
					session: {
						model: "gpt-live-1.2",
						instructions: "読む",
						delegation: { type: "client" },
					},
					transport: { type: "webrtc", sdp: "offer-sdp" },
				});
				return new Response(
					JSON.stringify({ transport: { sdp: "answer-sdp" } }),
					{
						status: 200,
					},
				);
			},
		);
		await expect(
			new OpenAiLiveVoiceSessionRelay("key", fetchImpl).create({
				offerSdp: "offer-sdp",
				voice: "marin",
				instructions: "読む",
			}),
		).resolves.toEqual({ answerSdp: "answer-sdp" });
	});

	it("surfaces non-2xx errors", async () => {
		const fetchImpl = vi.fn(async () => new Response("no", { status: 500 }));
		await expect(
			new OpenAiLiveVoiceSessionRelay("key", fetchImpl).create({
				offerSdp: "offer",
				voice: "marin",
				instructions: "読む",
			}),
		).rejects.toThrow();
	});
});
