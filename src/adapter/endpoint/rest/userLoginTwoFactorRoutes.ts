import { Hono, type Context } from "hono";
import type {
	Clock,
	SessionRepository,
	TenantRepository,
	UserRepository,
} from "../../../domain/usecase/adapter-interface/repository";
import type { UserLoginChallengeRepository } from "../../../domain/usecase/adapter-interface/repository/UserLoginChallengeRepository";
import type { UserTwoFactorAuthenticationRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import { UserLoginTwoFactorVerify } from "../../../domain/usecase/UserLoginTwoFactorVerify";
import { errorResponse, readJson } from "./auth";
import {
	recordSignInWithSession,
	tenantAuditEntry,
	type TenantAuditRecorder,
} from "./tenantAuditRecorder";

const challengeCookie = "facilitator_login_challenge";

export type UserLoginTwoFactorRouteDeps = {
	tenantAudit?: TenantAuditRecorder;
	users: UserRepository;
	sessions: SessionRepository;
	tenants: TenantRepository;
	challenges: UserLoginChallengeRepository;
	twoFactors: UserTwoFactorAuthenticationRepository;
	clock: Clock;
	hashToken: (value: string) => Promise<string>;
	newSessionToken: () => string;
	secretKey: CryptoKey | null;
};

function readChallengeToken(context: Context, bodyToken: unknown) {
	if (typeof bodyToken === "string" && bodyToken !== "") return bodyToken;
	return (
		(context.req.header("cookie") ?? "").match(
			new RegExp(`(?:^|;\\s*)${challengeCookie}=([^;]+)`),
		)?.[1] ?? null
	);
}

export function createUserLoginTwoFactorRoutes(
	deps: UserLoginTwoFactorRouteDeps,
) {
	const routes = new Hono();

	routes.post("/login/two-factor", async (context) => {
		const secretKey = deps.secretKey;
		if (secretKey === null) {
			console.error(
				"two-factor login is unavailable: SECRET_ENCRYPTION_KEY is not set",
			);
			return errorResponse(context, "twoFactorKeyMissing");
		}
		const body = await readJson(context);
		const challengeToken = readChallengeToken(context, body.challengeToken);
		if (challengeToken === null)
			return errorResponse(context, "invalidCredentials", 401);
		const result = await UserLoginTwoFactorVerify(
			{
				users: deps.users,
				tenants: deps.tenants,
				sessions: deps.sessions,
				challenges: deps.challenges,
				twoFactors: deps.twoFactors,
				clock: deps.clock,
				hashToken: deps.hashToken,
				newSessionToken: deps.newSessionToken,
				secretKey,
				onBackupCodeUsed: deps.tenantAudit
					? async (user) =>
							deps.tenantAudit?.(
								tenantAuditEntry(context, {
									tenantId: user.tenantId,
									userId: user.id,
									action: "backupCodeUse",
									targetType: "user",
									targetId: user.id,
								}),
							)
					: undefined,
			},
			{ challengeToken, code: String(body.code ?? "") },
		);
		if (!result.ok) return errorResponse(context, "invalidCredentials", 401);
		const audit = deps.tenantAudit;
		if (audit)
			await recordSignInWithSession(deps, result.sessionToken, async () => {
				const user = await deps.users.findById(result.userId);
				if (user === null) throw new Error("signInUserMissing");
				await audit(
					tenantAuditEntry(context, {
						tenantId: user.tenantId,
						userId: user.id,
						action: "signIn",
						targetType: "user",
						targetId: user.id,
					}),
				);
			});
		const secure =
			new URL(context.req.url).protocol === "https:" ? " Secure;" : "";
		context.header(
			"Set-Cookie",
			`facilitator_session=${result.sessionToken}; HttpOnly;${secure} SameSite=Lax; Path=/`,
		);
		context.header(
			"Set-Cookie",
			`${challengeCookie}=; Max-Age=0; HttpOnly;${secure} SameSite=Lax; Path=/api`,
			{ append: true },
		);
		return context.json({ ok: true });
	});

	return routes;
}
