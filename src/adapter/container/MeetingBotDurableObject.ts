import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { D1MeetingRepository } from "../repository/d1/D1MeetingRepository";
import type { D1RepositoryDatabase } from "../repository/d1/D1RepositoryDatabase";
import { MeetingBotFailureRecord } from "../../domain/usecase/MeetingBotFailureRecord";
import { D1TenantMeetingMinuteReservationRepository } from "../repository/d1/D1TenantMeetingMinuteReservationRepository";
import {
	MeetingBotSupervisor,
	type BotContainer,
	type SupervisorStorage,
} from "./MeetingBotSupervisor";
import { BOT_PROFILE_OBJECT_KEY } from "./BotProfileOutbound";
type Environment = Record<string, unknown> & {
	DB: D1Database;
	BOT_PROFILES: R2Bucket;
	FACILITATOR_URL?: string;
	BOT_API_TOKEN?: string;
	OPENAI_API_KEY?: string;
	VOICE_COST_LIMIT_USD?: string;
	BOT_PROFILE_ENCRYPTION_KEY?: string;
};
type Context = {
	storage: {
		get<T>(key: string): Promise<T | undefined>;
		put<T>(key: string, value: T): Promise<void>;
		setAlarm(time: number): Promise<void>;
	};
	container: {
		running: boolean;
		images: { bot: unknown };
		start(options: Record<string, unknown>): Promise<void>;
		monitor(): Promise<void>;
		signal(signo: number): void;
		destroy(): Promise<void>;
		setInactivityTimeout(durationMs: number): Promise<void>;
		interceptOutboundHttp(host: string, outbound: unknown): Promise<void>;
	};
	exports: {
		BotProfileOutbound: (options: { props: Record<string, never> }) => unknown;
	};
};
export class MeetingBotDurableObject {
	private readonly environmentValues: Environment;
	private readonly supervisor: MeetingBotSupervisor;
	constructor(ctx: Context, env: Environment) {
		this.environmentValues = env;
		const database = env.DB as unknown as D1RepositoryDatabase;
		const meetings = new D1MeetingRepository(database);
		const failure = new MeetingBotFailureRecord({ meetings });
		const reservations = new D1TenantMeetingMinuteReservationRepository(
			database,
		);
		const container: BotContainer = {
			get running() {
				return ctx.container.running;
			},
			start: async (options) => {
				await ctx.container.interceptOutboundHttp(
					"bot-profile.internal",
					ctx.exports.BotProfileOutbound({ props: {} }),
				);
				await ctx.container.start({
					image: ctx.container.images.bot,
					instance: "standard-4",
					enableInternet: true,
					entrypoint: options.entrypoint,
					env: options.env,
				});
			},
			monitor: () => ctx.container.monitor(),
			signal: (signo) => ctx.container.signal(signo),
			destroy: () => ctx.container.destroy(),
			setInactivityTimeout: (duration) =>
				ctx.container.setInactivityTimeout(duration),
		};
		this.supervisor = new MeetingBotSupervisor({
			storage: ctx.storage as SupervisorStorage,
			container,
			environment: () => this.environment(),
			assertProfileAvailable: async () => {
				if (!(await env.BOT_PROFILES.head(BOT_PROFILE_OBJECT_KEY)))
					throw new Error("R2 profile object is unavailable");
			},
			recordFailure: async (meetingId) => {
				await failure.run(meetingId, null);
				await reservations.release(meetingId);
			},
			now: () => Date.now(),
		});
		void this.supervisor.resume();
	}
	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		if (request.method === "POST" && url.pathname === "/start") {
			const input = (await request.json()) as {
				meetingId: string;
				endsAt: string;
			};
			return Response.json(await this.supervisor.start(input));
		}
		if (request.method === "POST" && url.pathname === "/stop") {
			await this.supervisor.stop();
			return new Response(null, { status: 204 });
		}
		return new Response(null, { status: 404 });
	}
	async alarm(): Promise<void> {
		await this.supervisor.alarm();
	}
	private environment(): Record<string, string> {
		const names = [
			"FACILITATOR_URL",
			"BOT_API_TOKEN",
			"OPENAI_API_KEY",
			"VOICE_COST_LIMIT_USD",
			"BOT_PROFILE_ENCRYPTION_KEY",
		] as const;
		const result: Record<string, string> = {};
		for (const name of names) {
			const value = this.environmentValues[name];
			if (typeof value !== "string" || value.length === 0)
				throw new Error(`Missing ${name}`);
			result[name] = value;
		}
		return result;
	}
}
