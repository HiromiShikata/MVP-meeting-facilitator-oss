import { HttpHumanInterviewScheduler } from "../repository/human-interview/HttpHumanInterviewScheduler";
import { OpenAiLiveInterviewGateway } from "../repository/openai/OpenAiLiveInterviewGateway";
import type { InterviewLiveTranscriptSink } from "../../domain/usecase/adapter-interface/InterviewLiveTranscriptSink";
import {
	InterviewLiveSessionError,
	InterviewLiveSessionSupervisor,
	type LiveSessionStorage,
} from "./InterviewLiveSessionSupervisor";

type DurableObjectContext = {
	storage: LiveSessionStorage;
};
type DurableObjectEnvironment = {
	FACILITATOR_URL?: string;
	OPENAI_BASE_URL?: string;
	OPENAI_API_KEY?: string;
	BOT_API_TOKEN?: string;
	VOICE_COST_LIMIT_USD?: string;
	INTERVIEW_BOOKING_ID?: string;
	INTERVIEW_STARTS_AT_ISO?: string;
	INTERVIEW_APPLICANT_INSTRUCTIONS?: string;
	INTERVIEW_VOICE?: string;
};

class HttpInterviewLiveTranscriptSink implements InterviewLiveTranscriptSink {
	constructor(
		private readonly baseUrl: string,
		private readonly bookingId: string,
		private readonly apiKey: string,
	) {}

	async append(
		lines: Parameters<InterviewLiveTranscriptSink["append"]>[0],
	): Promise<void> {
		const response = await fetch(
			`${this.baseUrl}/api/human-interviews/${this.bookingId}/transcript`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${this.apiKey}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ lines }),
			},
		);
		if (!response.ok)
			throw new Error(`Transcript append failed: ${response.status}`);
	}

	async refuse(): Promise<void> {
		const response = await fetch(
			`${this.baseUrl}/api/human-interviews/${this.bookingId}/refuse`,
			{
				method: "POST",
				headers: { Authorization: `Bearer ${this.apiKey}` },
			},
		);
		if (!response.ok)
			throw new Error(`Transcript refusal failed: ${response.status}`);
	}
}

export class InterviewLiveSessionDurableObject {
	private readonly interviewId: string;
	private readonly supervisor: InterviewLiveSessionSupervisor;

	constructor(ctx: DurableObjectContext, env: DurableObjectEnvironment) {
		this.interviewId = env.INTERVIEW_BOOKING_ID ?? "unknown-interview";
		const baseUrl = env.FACILITATOR_URL ?? "http://localhost";
		const apiKey = env.BOT_API_TOKEN ?? "";
		this.supervisor = new InterviewLiveSessionSupervisor({
			storage: ctx.storage,
			gateway: new OpenAiLiveInterviewGateway({
				baseUrl: env.OPENAI_BASE_URL ?? "https://api.openai.com",
				apiKey: env.OPENAI_API_KEY ?? "",
			}),
			transcripts: new HttpInterviewLiveTranscriptSink(
				baseUrl,
				this.interviewId,
				apiKey,
			),
			humanInterviews: new HttpHumanInterviewScheduler({ baseUrl, apiKey }),
			now: () => Date.now(),
			interview: {
				bookingId: this.interviewId,
				startsAtIso: env.INTERVIEW_STARTS_AT_ISO ?? new Date().toISOString(),
				applicantInstructions: env.INTERVIEW_APPLICANT_INSTRUCTIONS ?? "",
				voice: env.INTERVIEW_VOICE ?? "alloy",
			},
			costLimitUsd: Number(env.VOICE_COST_LIMIT_USD ?? "1.5"),
			costPerMinuteUsd: 0.05,
		});
	}

	async fetch(request: Request): Promise<Response> {
		try {
			const url = new URL(request.url);
			if (request.method === "POST" && url.pathname === "/connections") {
				const body = (await request.json()) as { offerSdp?: unknown };
				if (typeof body.offerSdp !== "string")
					return Response.json({ error: "invalid request" }, { status: 400 });
				return Response.json(
					await this.supervisor.openConnection(body.offerSdp),
				);
			}
			if (request.method === "POST" && url.pathname === "/heartbeat")
				return Response.json(await this.supervisor.heartbeat());
			if (request.method === "POST" && url.pathname === "/finish")
				return Response.json(await this.supervisor.finish());
			if (request.method === "GET" && url.pathname === "/human-interview-slots")
				return Response.json(await this.supervisor.listHumanInterviewSlots());
			if (request.method === "POST" && url.pathname === "/human-interviews") {
				const body = (await request.json()) as { startsAtIso?: unknown };
				if (typeof body.startsAtIso !== "string")
					return Response.json({ error: "invalid request" }, { status: 400 });
				return Response.json(
					await this.supervisor.reserveHumanInterview(body.startsAtIso),
				);
			}
			if (request.method === "POST" && url.pathname === "/refuse") {
				await this.supervisor.refuseTranscript();
				return new Response(null, { status: 204 });
			}
			return new Response(null, { status: 404 });
		} catch (error) {
			console.error(
				this.interviewId,
				error instanceof Error ? error.message : "interview live failure",
			);
			if (error instanceof InterviewLiveSessionError)
				return Response.json(
					{ error: error.code },
					{ status: error.code === "upstreamFailure" ? 502 : 409 },
				);
			return Response.json({ error: "upstreamFailure" }, { status: 502 });
		}
	}

	async alarm(): Promise<void> {
		try {
			await this.supervisor.alarm();
		} catch (error) {
			console.error(
				this.interviewId,
				error instanceof Error ? error.message : "interview live failure",
			);
		}
	}
}
