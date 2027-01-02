import type { D1Database, Fetcher, R2Bucket } from "@cloudflare/workers-types";
import { createFacilitatorApp } from "./src/adapter/endpoint/rest/createFacilitatorApp";
import { responseWithBrowserProtectionHeaders } from "./src/adapter/endpoint/rest/browserProtectionHeaders";
import type { FacilitatorDeps } from "./src/adapter/endpoint/rest/restTypes";
import {
	paidDepsOf,
	type FacilitatorCoreDeps,
	type FacilitatorExtraDeps,
	type FacilitatorPaidDeps,
} from "./src/adapter/endpoint/rest/featureDeps";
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
import { D1UserTwoFactorAuthenticationRepository } from "./src/adapter/repository/d1/D1UserTwoFactorAuthenticationRepository";
import { D1UserLoginChallengeRepository } from "./src/adapter/repository/d1/D1UserLoginChallengeRepository";
import { D1UserPasswordResetRepository } from "./src/adapter/repository/d1/D1UserPasswordResetRepository";
import { D1UserEmailVerificationRepository } from "./src/adapter/repository/d1/D1UserEmailVerificationRepository";
import { D1TermsDocumentVersionRepository } from "./src/adapter/repository/d1/D1TermsDocumentVersionRepository";
import { D1UserTermsDocumentVersionRepository } from "./src/adapter/repository/d1/D1UserTermsDocumentVersionRepository";
import { D1TenantSignUpWriter } from "./src/adapter/repository/d1/D1TenantSignUpWriter";
import { D1TenantContractRepository } from "./src/adapter/repository/d1/D1TenantContractRepository";
import { D1TenantPaymentRepository } from "./src/adapter/repository/d1/D1TenantPaymentRepository";
import { D1TenantUsageRepository } from "./src/adapter/repository/d1/D1TenantUsageRepository";
import { D1TenantMeetingMinuteReservationRepository } from "./src/adapter/repository/d1/D1TenantMeetingMinuteReservationRepository";
import { D1TenantCheckoutSessionRepository } from "./src/adapter/repository/d1/D1TenantCheckoutSessionRepository";
import { D1TenantStripeEventRepository } from "./src/adapter/repository/d1/D1TenantStripeEventRepository";
import { D1TenantIdentityProviderRepository } from "./src/adapter/repository/d1/D1TenantIdentityProviderRepository";
import { D1TenantSignOnRequestRepository } from "./src/adapter/repository/d1/D1TenantSignOnRequestRepository";
import { D1UsedSamlAssertionRepository } from "./src/adapter/repository/d1/D1UsedSamlAssertionRepository";
import { D1TenantAuditLogRepository } from "./src/adapter/repository/d1/D1TenantAuditLogRepository";
import { D1TenantDataExportRepository } from "./src/adapter/repository/d1/D1TenantDataExportRepository";
import { D1TenantDataRepository } from "./src/adapter/repository/d1/D1TenantDataRepository";
import { D1OperatorErrorStateRepository } from "./src/adapter/repository/d1/D1OperatorErrorStateRepository";
import type { D1RepositoryDatabase } from "./src/adapter/repository/d1/D1RepositoryDatabase";
import { R2ObjectStorage } from "./src/adapter/repository/r2/R2ObjectStorage";
import { OpenAiMinutesDraftGenerator } from "./src/adapter/repository/openai/OpenAiMinutesDraftGenerator";
import { OpenAiLiveVoiceSessionRelay } from "./src/adapter/repository/openai/OpenAiLiveVoiceSessionRelay";
import { GoogleOAuthIdentityRepository } from "./src/adapter/repository/google/GoogleOAuthIdentityRepository";
import { XmlCryptoSamlGateway } from "./src/adapter/repository/saml/XmlCryptoSamlGateway";
import { createOpenIdConnectGateway } from "./src/adapter/identity/OpenIdConnectHttp";
import { createAesGcmSecretCipher } from "./src/adapter/identity/AesGcmSecretCipher";
import {
	decodeBase64Url,
	pkceS256Challenge,
	randomBase64UrlToken,
} from "./src/adapter/identity/encoding";
import { SesMailSender } from "./src/adapter/mail/SesMailSender";
import { ConsoleMailSender } from "./src/adapter/mail/ConsoleMailSender";
import { alwaysRequiredEnvironmentNames } from "./scripts/required-worker-environment.mjs";
import { StripePaymentGateway } from "./src/adapter/gateway/StripePaymentGateway";
import { hashToken } from "./src/domain/usecase/tokenHash";
import { hashPassword } from "./src/domain/entity/UserPassword";
import { verifyPassword } from "./src/domain/entity/UserPassword";
import { MeetingRetentionPurge } from "./src/domain/usecase/MeetingRetentionPurge";
import {
	readPaidPlans,
	readPaidSignUpConfig,
	isPaidSignUpInvitedEmailAllowed,
	isPaidSignUpInvited,
	type PaidSignUpConfig,
} from "./src/adapter/config/paidSignUpConfig";
import { createCodeHmacHasher } from "./src/adapter/identity/codeHmac";
import { D1UserTwoFactorDisableAttemptRepository } from "./src/adapter/repository/d1/D1UserTwoFactorDisableAttemptRepository";
import type { PaidSignUpDeps } from "./src/adapter/endpoint/rest/featureDeps";
import { TenantDataPurge } from "./src/domain/usecase/TenantDataPurge";
import { UserEmailVerificationPurge } from "./src/domain/usecase/UserEmailVerificationPurge";
import {
	OperatorErrorDailySummaryFlush,
	OperatorScheduledPartFailureNotify,
} from "./src/domain/usecase/OperatorErrorNotify";
import { ScheduledDailyWork } from "./src/domain/usecase/ScheduledDailyWork";

import { MeetingBotDueLaunch } from "./src/domain/usecase/MeetingBotDueLaunch";
import { MeetingBotFailureRecord } from "./src/domain/usecase/MeetingBotFailureRecord";
import { DurableObjectMeetingBotStarter } from "./src/adapter/container/DurableObjectMeetingBotStarter";
import { MeetingBotDurableObject } from "./src/adapter/container/MeetingBotDurableObject";
import { BotProfileOutbound } from "./src/adapter/container/BotProfileOutbound";
import { CalendarInvitationSyncRun } from "./src/adapter/endpoint/scheduled/CalendarInvitationSyncRun";
import { CalendarInvitationMeetingReceiver } from "./src/adapter/endpoint/scheduled/CalendarInvitationMeetingReceiver";
import { facilitatorDisabledResponse } from "./src/adapter/endpoint/facilitatorAvailability";
export { MeetingBotDurableObject, BotProfileOutbound };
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
	BOT_PROFILES: R2Bucket;
	FACILITATOR_URL?: string;
	VOICE_COST_LIMIT_USD?: string;
	BOT_PROFILE_ENCRYPTION_KEY?: string;
	OPENAI_API_KEY?: string;
	BOT_API_TOKEN?: string;
	GOOGLE_OAUTH_CLIENT_ID?: string;
	GOOGLE_OAUTH_CLIENT_SECRET?: string;
	SECRET_ENCRYPTION_KEY?: string;
	CODE_HASH_KEY?: string;
	MAIL_SENDER?: string;
	SES_REGION?: string;
	SES_ACCESS_KEY_ID?: string;
	SES_SECRET_ACCESS_KEY?: string;
	MAIL_FROM_ADDRESS?: string;
	OPERATOR_EMAIL?: string;
	PAID_SIGN_UP_ENABLED?: string;
	PAID_SIGN_UP_INVITED_EMAILS?: string;
	APP_BASE_URL?: string;
	STRIPE_SECRET_KEY?: string;
	STRIPE_WEBHOOK_SECRET?: string;
	PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN?: string;
	PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN?: string;
	PAID_PLAN_INCLUDED_MEETING_MINUTES?: string;
	PAID_PLAN_STRIPE_PRICE_ID?: string;
	PAID_PLAN_STRIPE_TAX_RATE_ID?: string;
	GOOGLE_CALENDAR_CLIENT_ID: string;
	GOOGLE_CALENDAR_CLIENT_SECRET: string;
	GOOGLE_CALENDAR_REFRESH_TOKEN: string;
	MEETING_BOT_ADDRESS?: string;
	MEETING_BOT_ACCOUNT?: string;
	FACILITATOR_ENABLED?: string;
};
type AssetRequest = Parameters<Fetcher["fetch"]>[0];

const requiredEnv = (env: Bindings, names: readonly string[]): string[] => {
	const missing = names.filter((name) => !env[name as keyof Bindings]);
	if (missing.length > 0)
		throw new Error(`missing environment values: ${missing.join(", ")}`);
	return names.map((name) => env[name as keyof Bindings] as string);
};

const sixDigitCode = () =>
	String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(
		6,
		"0",
	);

function buildCoreDeps(
	env: Bindings,
	database: D1RepositoryDatabase,
): FacilitatorCoreDeps {
	return {
		contracts: new D1TenantContractRepository(database),
		usages: new D1TenantUsageRepository(database),
		meetingMinuteReservations: new D1TenantMeetingMinuteReservationRepository(
			database,
		),
		plans: readPaidPlans(env),
	};
}

const importSecretEncryptionKey = (value: string): Promise<CryptoKey> =>
	crypto.subtle.importKey(
		"raw",
		decodeBase64Url(value),
		{ name: "AES-GCM" },
		false,
		["encrypt", "decrypt"],
	);

async function buildPaidDeps(
	env: Bindings,
	database: D1RepositoryDatabase,
	paid: PaidSignUpConfig,
): Promise<FacilitatorPaidDeps> {
	const [
		secretEncryptionKey,
		codeHashKey,
		sesRegion,
		sesAccessKeyId,
		sesSecretAccessKey,
		mailFromAddress,
		operatorEmail,
	] = requiredEnv(env, alwaysRequiredEnvironmentNames);
	const hashCode = await createCodeHmacHasher(codeHashKey);
	const mailSender =
		env.MAIL_SENDER === "console"
			? new ConsoleMailSender()
			: new SesMailSender({
					fetch: (input, init) => fetch(input, init),
					region: sesRegion,
					accessKeyId: sesAccessKeyId,
					secretAccessKey: sesSecretAccessKey,
					fromAddress: mailFromAddress,
					now: () => new Date(),
				});
	const secretCipher = await createAesGcmSecretCipher(secretEncryptionKey);
	const secretKey = await importSecretEncryptionKey(secretEncryptionKey);
	const sessions = new D1SessionRepository(env.DB);
	const termsDocumentVersions = new D1TermsDocumentVersionRepository(database);
	const userTermsDocumentVersions = new D1UserTermsDocumentVersionRepository(
		database,
	);
	const paidSignUp: PaidSignUpDeps = {
		signUp: {
			verifications: new D1UserEmailVerificationRepository(database),
			termsDocumentVersions,
			userTermsDocumentVersions,
			signUpWriter: new D1TenantSignUpWriter(
				env.DB as unknown as ConstructorParameters<
					typeof D1TenantSignUpWriter
				>[0],
			),
			mailSender,
			newId: () => crypto.randomUUID(),
			newCode: sixDigitCode,
			newTenantId: () => `tenant-${crypto.randomUUID()}`,
			newUserId: () => `user-${crypto.randomUUID()}`,
			isInvitedEmailAllowed: (email) =>
				isPaidSignUpInvitedEmailAllowed(env, email),
		},
		billing: {
			payments: new D1TenantPaymentRepository(database),
			stripeEvents: new D1TenantStripeEventRepository(database),
			checkouts: new D1TenantCheckoutSessionRepository(database),
			stripe: new StripePaymentGateway({
				fetch: (input, init) => fetch(input, init),
				secretKey: paid.stripeSecretKey,
				taxRateId: paid.plans[0]?.stripeTaxRateId,
			}),
			webhookSecret: paid.stripeWebhookSecret,
			newId: () => crypto.randomUUID(),
			appBaseUrl: paid.appBaseUrl,
			isInvitedEmailAllowed: (email) =>
				isPaidSignUpInvitedEmailAllowed(env, email),
		},
	};
	return {
		invitedOnly: isPaidSignUpInvited(env),
		identity: {
			identityProviders: new D1TenantIdentityProviderRepository(database),
			signOnRequests: new D1TenantSignOnRequestRepository(database),
			usedSamlAssertions: new D1UsedSamlAssertionRepository(database),
			secretCipher,
			oidcGateway: createOpenIdConnectGateway((input, init) =>
				fetch(input, init),
			),
			samlGateway: new XmlCryptoSamlGateway(),
			randomToken: () => randomBase64UrlToken(32),
			pkceChallenge: pkceS256Challenge,
		},
		accountSecurity: {
			sessionRevocations: sessions,
			passwordResets: new D1UserPasswordResetRepository(database),
			twoFactors: new D1UserTwoFactorAuthenticationRepository(database),
			challenges: new D1UserLoginChallengeRepository(database),
			mailSender,
			secretKey,
			issuer: "Facilitator",
			verifyPassword,
			hashPassword,
			newResetCode: sixDigitCode,
			newBackupCode: () => randomBase64UrlToken(8),
			newTotpSecret: () => crypto.getRandomValues(new Uint8Array(20)),
			twoFactorDisableAttempts: new D1UserTwoFactorDisableAttemptRepository(
				database,
			),
		},
		hashCode,
		paidSignUp,
		audit: {
			auditLogs: new D1TenantAuditLogRepository(database),
			dataExports: new D1TenantDataExportRepository(database),
			tenantData: new D1TenantDataRepository(database),
			objectStorage: new R2ObjectStorage(env.RECORDINGS),
			newId: () => crypto.randomUUID(),
		},
		operatorErrors: {
			states: new D1OperatorErrorStateRepository(database),
			mailSender,
			operatorEmail,
		},
	};
}

async function buildExtraDeps(
	env: Bindings,
	database: D1RepositoryDatabase,
): Promise<FacilitatorExtraDeps> {
	const core = buildCoreDeps(env, database);
	const paid = readPaidSignUpConfig(env);
	if (paid === null)
		return env.SECRET_ENCRYPTION_KEY
			? {
					...core,
					secretKey: await importSecretEncryptionKey(env.SECRET_ENCRYPTION_KEY),
				}
			: core;
	return { ...core, ...(await buildPaidDeps(env, database, paid)) };
}

async function respond(request: Request, env: Bindings) {
	const requestUrl = new URL(request.url);
	if (env.FACILITATOR_ENABLED !== "true")
		return facilitatorDisabledResponse(requestUrl.pathname);

	const database = env.DB as unknown as D1RepositoryDatabase;
	const base: FacilitatorDeps = {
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
		loginChallenge: {
			twoFactors: new D1UserTwoFactorAuthenticationRepository(database),
			challenges: new D1UserLoginChallengeRepository(database),
			clock: { nowIso: () => new Date().toISOString() },
			newLoginChallengeToken: () => randomBase64UrlToken(32),
			hashToken,
		},
		meetings: new D1MeetingRepository(database),
		facilitators: new D1MeetingFacilitatorRepository(database),
		meetingRecords: new D1MeetingRecordRepository(database),
		objectStorage: new R2ObjectStorage(env.RECORDINGS),
		minutesDraftGenerator: new OpenAiMinutesDraftGenerator(
			env.OPENAI_API_KEY ?? null,
		),
		voiceSessions: new OpenAiLiveVoiceSessionRelay(env.OPENAI_API_KEY ?? null),
		botApiToken: env.BOT_API_TOKEN ?? null,
		googleOAuth: {
			clientId: env.GOOGLE_OAUTH_CLIENT_ID ?? "",
			clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
			identityRepository: new GoogleOAuthIdentityRepository(),
		},
		meetingBotStopper: new DurableObjectMeetingBotStarter(env.MEETING_BOT),
		meetingBotAddress: env.MEETING_BOT_ADDRESS,
		meetingBotAccount: env.MEETING_BOT_ACCOUNT,
	};
	const wired = createFacilitatorApp(base, await buildExtraDeps(env, database));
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
}

const handler = {
	async fetch(request: Request, env: Bindings) {
		return responseWithBrowserProtectionHeaders(
			request.url,
			(await respond(request, env)) as Response,
		);
	},
	async scheduled(
		controller: { cron: string; scheduledTime?: number },
		env: Bindings,
	) {
		const database = env.DB as unknown as D1RepositoryDatabase;
		const scheduledDate =
			controller.scheduledTime === undefined
				? new Date()
				: new Date(controller.scheduledTime);
		if (controller.cron === "0 3 * * *") {
			const extra = await buildExtraDeps(env, database);
			const paid = paidDepsOf(extra);
			const nowIso = new Date().toISOString();
			await ScheduledDailyWork({
				parts: [
					{
						name: "MeetingRetentionPurge",
						run: () =>
							new MeetingRetentionPurge({
								meetings: new D1MeetingRepository(database),
								tenants: new D1TenantRepository(env.DB),
								meetingRecords: new D1MeetingRecordRepository(database),
								objectStorage: new R2ObjectStorage(env.RECORDINGS),
							}).run(scheduledDate),
					},
					{
						name: "TenantDataPurge",
						run: () =>
							TenantDataPurge({
								listTenantIdsDueForDeletion: (at) =>
									extra.contracts.listTenantIdsDueForDeletion(at),
								tenantData: new D1TenantDataRepository(database),
								objectStorage: new R2ObjectStorage(env.RECORDINGS),
								userEmailVerifications: new D1UserEmailVerificationRepository(
									database,
								),
								clock: { nowIso: () => nowIso },
							}),
					},
					{
						name: "UserEmailVerificationPurge",
						run: () =>
							UserEmailVerificationPurge({
								verifications: new D1UserEmailVerificationRepository(database),
								clock: { nowIso: () => nowIso },
							}),
					},
				],
				reportPartFailure: async (partName, error) => {
					if (paid)
						await OperatorScheduledPartFailureNotify(paid.operatorErrors, {
							partName,
							error,
						});
				},
				summary: async () => {
					if (paid)
						await OperatorErrorDailySummaryFlush(paid.operatorErrors, {
							nowIso,
						});
				},
			});
			return;
		}
		if (controller.cron === "* * * * *") {
			if (env.FACILITATOR_ENABLED !== "true") return;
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
					...buildCoreDeps(env, database),
					bots: new DurableObjectMeetingBotStarter(env.MEETING_BOT),
					failures: new MeetingBotFailureRecord({
						meetings: new D1MeetingRepository(database),
					}),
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
