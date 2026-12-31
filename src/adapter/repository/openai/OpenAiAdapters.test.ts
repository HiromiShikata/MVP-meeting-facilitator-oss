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
