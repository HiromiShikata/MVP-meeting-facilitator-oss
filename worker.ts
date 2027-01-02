import type { D1Database, Fetcher, R2Bucket } from "@cloudflare/workers-types";
import { createFacilitatorApp } from "./src/adapter/endpoint/rest/createFacilitatorApp";
import { D1UserRepository } from "./src/adapter/repository/d1/D1UserRepository";
import { D1SessionRepository } from "./src/adapter/repository/d1/D1SessionRepository";
import { D1InvitationRepository } from "./src/adapter/repository/d1/D1InvitationRepository";
import { D1OrganizationRepository } from "./src/adapter/repository/d1/D1OrganizationRepository";
import { D1RoleRepository } from "./src/adapter/repository/d1/D1RoleRepository";
import { D1UserRoleGrantRepository } from "./src/adapter/repository/d1/D1UserRoleGrantRepository";
import { D1TenantRepository } from "./src/adapter/repository/d1/D1TenantRepository";
import { D1MeetingRepository } from "./src/adapter/repository/d1/D1MeetingRepository";
import { D1MeetingFacilitatorRepository } from "./src/adapter/repository/d1/D1MeetingFacilitatorRepository";
import { D1MeetingRecordRepository } from "./src/adapter/repository/d1/D1MeetingRecordRepository";
import type { D1RepositoryDatabase } from "./src/adapter/repository/d1/D1RepositoryDatabase";
import { R2ObjectStorage } from "./src/adapter/repository/r2/R2ObjectStorage";
import { OpenAiMinutesDraftGenerator } from "./src/adapter/repository/openai/OpenAiMinutesDraftGenerator";
import { OpenAiLiveVoiceSessionRelay } from "./src/adapter/repository/openai/OpenAiLiveVoiceSessionRelay";
import { hashToken } from "./src/domain/usecase/tokenHash";
import { hashPassword } from "./src/domain/entity/UserPassword";
import { verifyPassword } from "./src/domain/entity/UserPassword";
import { MeetingRetentionPurge } from "./src/domain/usecase/MeetingRetentionPurge";
import { MeetingBotDueLaunch } from "./src/domain/usecase/MeetingBotDueLaunch";
import { DurableObjectMeetingBotStarter } from "./src/adapter/container/DurableObjectMeetingBotStarter";
import { MeetingBotDurableObject } from "./src/adapter/container/MeetingBotDurableObject";
import { BotProfileOutbound } from "./src/adapter/container/BotProfileOutbound";
import { GoogleOAuthIdentityRepository } from "./src/adapter/repository/google/GoogleOAuthIdentityRepository";
import { CalendarInvitationSyncRun } from "./src/adapter/endpoint/scheduled/CalendarInvitationSyncRun";
import { CalendarInvitationMeetingReceiver } from "./src/adapter/endpoint/scheduled/CalendarInvitationMeetingReceiver";
import { facilitatorDisabledResponse } from "./src/adapter/endpoint/facilitatorAvailability";
import { InterviewLiveSessionDurableObject } from "./src/adapter/interviewLive/InterviewLiveSessionDurableObject";
export {
	MeetingBotDurableObject,
	BotProfileOutbound,
	InterviewLiveSessionDurableObject,
};
type Bindings = {
	DB: D1Database;
	RECORDINGS: R2Bucket;
	ASSETS: Fetcher;
	MEETING_BOT: {
		idFromName(name: string): unknown;
		get(id: unknown): {
			fetch(input: string, init?: RequestInit): Promise<Response>;
		};
	};
	INTERVIEW_LIVE_SESSION: {
		idFromName(name: string): unknown;
		get(id: unknown): {
			fetch(input: string, init?: RequestInit): Promise<Response>;
		};
	};
	BOT_PROFILES: R2Bucket;
	FACILITATOR_URL?: string;
	VOICE_COST_LIMIT_USD?: string;
	BOT_PROFILE_ENCRYPTION_KEY?: string;
	OPENAI_API_KEY?: string;
	OPENAI_BASE_URL?: string;
	BOT_API_TOKEN?: string;
	GOOGLE_OAUTH_CLIENT_ID?: string;
	GOOGLE_OAUTH_CLIENT_SECRET?: string;
	GOOGLE_CALENDAR_CLIENT_ID: string;
	GOOGLE_CALENDAR_CLIENT_SECRET: string;
	GOOGLE_CALENDAR_REFRESH_TOKEN: string;
	MEETING_BOT_ADDRESS?: string;
	MEETING_BOT_ACCOUNT?: string;
	FACILITATOR_ENABLED?: string;
};
type AssetRequest = Parameters<Fetcher["fetch"]>[0];
const handler = {
	async fetch(request: Request, env: Bindings) {
		const requestUrl = new URL(request.url);
		if (env.FACILITATOR_ENABLED !== "true")
			return facilitatorDisabledResponse(requestUrl.pathname);

		const database = env.DB as unknown as D1RepositoryDatabase;
		const wired = createFacilitatorApp({
			users: new D1UserRepository(env.DB),
			sessions: new D1SessionRepository(env.DB),
			invitations: new D1InvitationRepository(env.DB),
			organizations: new D1OrganizationRepository(env.DB),
			roles: new D1RoleRepository(env.DB),
			grants: new D1UserRoleGrantRepository(env.DB),
			tenants: new D1TenantRepository(env.DB),
			clock: { nowIso: () => new Date().toISOString() },
			newSessionToken: () => crypto.randomUUID(),
			newInvitationToken: () => crypto.randomUUID(),
			hashToken,
			hashPassword,
			verifyPassword,
			meetings: new D1MeetingRepository(database),
			facilitators: new D1MeetingFacilitatorRepository(database),
			meetingRecords: new D1MeetingRecordRepository(database),
			objectStorage: new R2ObjectStorage(env.RECORDINGS),
			minutesDraftGenerator: new OpenAiMinutesDraftGenerator(
				env.OPENAI_API_KEY ?? null,
			),
			voiceSessions: new OpenAiLiveVoiceSessionRelay(
				env.OPENAI_API_KEY ?? null,
			),
			botApiToken: env.BOT_API_TOKEN ?? null,
			googleOAuth: {
				clientId: env.GOOGLE_OAUTH_CLIENT_ID ?? "",
				clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
				identityRepository: new GoogleOAuthIdentityRepository(),
			},
			meetingBotStopper: new DurableObjectMeetingBotStarter(env.MEETING_BOT),
			meetingBotAddress: env.MEETING_BOT_ADDRESS,
			meetingBotAccount: env.MEETING_BOT_ACCOUNT,
		});
		if (requestUrl.pathname.startsWith("/api/")) return wired.fetch(request);
		const assetResponse = await env.ASSETS.fetch(
			request.clone() as unknown as AssetRequest,
		);
		if (assetResponse.status !== 404) return assetResponse;
		const indexUrl = new URL(request.url);
		indexUrl.pathname = "/";
		return env.ASSETS.fetch(
			new Request(indexUrl, request) as unknown as AssetRequest,
		);
	},
	async scheduled(
		controller: { cron: string; scheduledTime?: number },
		env: Bindings,
	) {
		const scheduledDate =
			controller.scheduledTime === undefined
				? new Date()
				: new Date(controller.scheduledTime);
		if (controller.cron === "0 3 * * *") {
			const database = env.DB as unknown as D1RepositoryDatabase;
			await new MeetingRetentionPurge({
				meetings: new D1MeetingRepository(database),
				tenants: new D1TenantRepository(env.DB),
				meetingRecords: new D1MeetingRecordRepository(database),
				objectStorage: new R2ObjectStorage(env.RECORDINGS),
			}).run(scheduledDate);
			return;
		}
		if (controller.cron === "* * * * *") {
			if (env.FACILITATOR_ENABLED !== "true") return;
			const database = env.DB as unknown as D1RepositoryDatabase;
			const errors: unknown[] = [];
			try {
				await CalendarInvitationSyncRun({
					env,
					invitations: CalendarInvitationMeetingReceiver({
						botAddress: env.MEETING_BOT_ADDRESS,
						tenants: new D1TenantRepository(env.DB),
						meetings: new D1MeetingRepository(database),
						facilitators: new D1MeetingFacilitatorRepository(database),
						users: new D1UserRepository(env.DB),
						organizations: new D1OrganizationRepository(env.DB),
					}),
				});
			} catch (error) {
				errors.push(error);
			}
			try {
				await new MeetingBotDueLaunch({
					meetings: new D1MeetingRepository(database),
					tenants: new D1TenantRepository(env.DB),
					bots: new DurableObjectMeetingBotStarter(env.MEETING_BOT),
				}).run(scheduledDate);
			} catch (error) {
				errors.push(error);
			}
			if (errors.length === 1) throw errors[0];
			if (errors.length > 1) throw new AggregateError(errors);
		}
	},
};
export default handler;
