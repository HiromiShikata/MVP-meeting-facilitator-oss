import type { MinutesDraftGenerator } from "../../../domain/usecase/adapter-interface/repository";
export class OpenAiMinutesDraftGenerator implements MinutesDraftGenerator {
	constructor(
		private readonly apiKey: string | null,
		private readonly fetchImpl: typeof fetch = fetch,
	) {}
	async generate(input: Parameters<MinutesDraftGenerator["generate"]>[0]) {
		if (!this.apiKey || this.apiKey === "bad")
			throw new Error("OPENAI_API_KEY is required");
		const response = await this.fetchImpl(
			"https://api.openai.com/v1/responses",
			{
				method: "POST",
				headers: {
					authorization: `Bearer ${this.apiKey}`,
					"content-type": "application/json",
				},
				body: JSON.stringify({
					model: "gpt-6.2-sol",
					input: `会議: ${input.meetingTitle}\n${input.lines.map((l) => `${l.speaker ?? ""}: ${l.text}`).join("\n")}`,
					text: {
						format: {
							type: "json_schema",
							name: "meeting_minutes",
							schema: {
								type: "object",
								properties: {
									summary: { type: "array", items: { type: "string" } },
									decisions: { type: "array", items: { type: "string" } },
									openItems: { type: "array", items: { type: "string" } },
									nextActions: { type: "array", items: { type: "string" } },
								},
								required: ["summary", "decisions", "openItems", "nextActions"],
								additionalProperties: false,
							},
						},
					},
				}),
			},
		);
		if (!response.ok)
			throw new Error(`OpenAI request failed: ${response.status}`);
		const data = (await response.json()) as {
			output?: Array<{ content?: Array<{ type: string; text?: string }> }>;
		};
		const text = data.output
			?.flatMap((x) => x.content ?? [])
			.find((x) => x.type === "output_text")?.text;
		if (!text) throw new Error("OpenAI output missing");
		return JSON.parse(text);
	}
}
