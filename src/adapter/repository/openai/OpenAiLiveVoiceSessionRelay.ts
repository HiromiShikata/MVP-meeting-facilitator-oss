import type { VoiceSessionRelay } from "../../../domain/usecase/adapter-interface/repository";
export class OpenAiLiveVoiceSessionRelay implements VoiceSessionRelay {
	constructor(
		private readonly apiKey: string | null,
		private readonly fetchImpl: typeof fetch = fetch,
	) {}
	async create(input: Parameters<VoiceSessionRelay["create"]>[0]) {
		if (!this.apiKey) throw new Error("OPENAI_API_KEY is required");
		const response = await this.fetchImpl(
			"https://api.openai.com/v1/live/sessions",
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${this.apiKey}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					session: {
						model: "gpt-live-1.2",
						instructions: input.instructions,
						delegation: { type: "client" },
					},
					transport: { type: "webrtc", sdp: input.offerSdp },
				}),
			},
		);
		if (!response.ok)
			throw new Error(`OpenAI request failed: ${response.status}`);
		const data = (await response.json()) as { transport?: { sdp?: string } };
		if (!data.transport?.sdp) throw new Error("OpenAI answer missing");
		return { answerSdp: data.transport.sdp };
	}
}
