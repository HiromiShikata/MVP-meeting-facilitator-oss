import type { HumanInterviewScheduler } from "../../../domain/usecase/adapter-interface/HumanInterviewScheduler";

export class HttpHumanInterviewScheduler implements HumanInterviewScheduler {
	private readonly baseUrl: string;
	private readonly apiKey: string;
	private readonly fetchImpl: typeof fetch;

	constructor(input: {
		baseUrl: string;
		apiKey: string;
		fetchImpl?: typeof fetch;
	}) {
		this.baseUrl = input.baseUrl.replace(/\/$/, "");
		this.apiKey = input.apiKey;
		this.fetchImpl = input.fetchImpl ?? fetch;
	}

	async listOpenSlots(): Promise<string[]> {
		const response = await this.fetchImpl(
			`${this.baseUrl}/api/human-interview-slots`,
			{
				headers: { Authorization: `Bearer ${this.apiKey}` },
			},
		);
		if (!response.ok)
			throw new Error(
				`Human interview slots request failed: ${response.status}`,
			);
		const body = (await response.json()) as { slotStartsIso?: unknown };
		if (
			!Array.isArray(body.slotStartsIso) ||
			!body.slotStartsIso.every((value) => typeof value === "string")
		)
			throw new Error("Human interview slots response is invalid");
		return body.slotStartsIso;
	}

	async reserve(input: {
		bookingId: string;
		startsAtIso: string;
	}): Promise<{ startsAtIso: string } | "taken"> {
		const response = await this.fetchImpl(
			`${this.baseUrl}/api/human-interviews`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${this.apiKey}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					bookingId: input.bookingId,
					startsAt: input.startsAtIso,
				}),
			},
		);
		if (response.status === 409) return "taken";
		if (!response.ok)
			throw new Error(`Human interview reservation failed: ${response.status}`);
		const body = (await response.json()) as { startsAt?: unknown };
		if (typeof body.startsAt !== "string")
			throw new Error("Human interview reservation response is invalid");
		return { startsAtIso: body.startsAt };
	}
}
