import { Hono, type Context } from "hono";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type {
	SessionRepository,
	TenantRepository,
	UserRepository,
} from "../../../domain/usecase/adapter-interface/repository";
import type { UserLoginChallengeRepository } from "../../../domain/usecase/adapter-interface/repository/UserLoginChallengeRepository";
import type { UserPasswordResetRepository } from "../../../domain/usecase/adapter-interface/repository/UserPasswordResetRepository";
import type { UserSessionRevocationRepository } from "../../../domain/usecase/adapter-interface/repository/UserSessionRevocationRepository";
import type { UserTwoFactorAuthenticationRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import { UserPasswordResetRequest } from "../../../domain/usecase/UserPasswordResetRequest";
import { UserPasswordResetConfirm } from "../../../domain/usecase/UserPasswordResetConfirm";
import { UserTwoFactorSetup } from "../../../domain/usecase/UserTwoFactorSetup";
import { UserTwoFactorEnable } from "../../../domain/usecase/UserTwoFactorEnable";
import { UserTwoFactorDisable } from "../../../domain/usecase/UserTwoFactorDisable";
import {
	UserTwoFactorDisableFailureRecord,
	UserTwoFactorDisableFailuresClear,
	UserTwoFactorDisableLocked,
} from "../../../domain/usecase/UserTwoFactorDisableLockout";
import type { UserTwoFactorDisableAttemptRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorDisableAttemptRepository";
import { UserTwoFactorStatusGet } from "../../../domain/usecase/UserTwoFactorStatusGet";
import { UserLoginTwoFactorVerify } from "../../../domain/usecase/UserLoginTwoFactorVerify";
import { errorResponse, readJson, type createAuth } from "./auth";
import {
	recordSignInWithSession,
	tenantAuditEntry,
	type TenantAuditRecorder,
} from "./tenantAuditRecorder";

const challengeCookie = "facilitator_login_challenge";

export type AccountSecurityRouteDeps = {
	tenantAudit?: TenantAuditRecorder;
	users: UserRepository;
	sessions: SessionRepository;
	sessionRevocations: UserSessionRevocationRepository;
	tenants: TenantRepository;
	clock: Clock;
	hashToken: (value: string) => Promise<string>;
	hashPassword: (value: string) => Promise<string>;
	verifyPassword: (value: string, hashed: string) => Promise<boolean>;
	newSessionToken: () => string;
	passwordResets: UserPasswordResetRepository;
	twoFactors: UserTwoFactorAuthenticationRepository;
	challenges: UserLoginChallengeRepository;
	mailSender: MailSender;
	secretKey: CryptoKey;
	issuer: string;
	newResetCode: () => string;
	newBackupCode: () => string;
	newTotpSecret: () => Uint8Array;
	requireAuth: ReturnType<typeof createAuth>["requireAuth"];
	hashCode: (value: string) => Promise<string>;
	twoFactorDisableAttempts: UserTwoFactorDisableAttemptRepository;
};

function readChallengeToken(context: Context, bodyToken: unknown) {
	if (typeof bodyToken === "string" && bodyToken !== "") return bodyToken;
	return (
		(context.req.header("cookie") ?? "").match(
			new RegExp(`(?:^|;\\s*)${challengeCookie}=([^;]+)`),
		)?.[1] ?? null
	);
}

export function createAccountSecurityRoutes(deps: AccountSecurityRouteDeps) {
	const routes = new Hono();
	const resetDependencies = () => ({
		users: deps.users,
		passwordResets: deps.passwordResets,
		mailSender: deps.mailSender,
		clock: deps.clock,
		newResetCode: deps.newResetCode,
		hashToken: deps.hashCode,
	});
	const twoFactorDependencies = () => ({
		twoFactors: deps.twoFactors,
		secretKey: deps.secretKey,
		clock: deps.clock,
		hashToken: deps.hashToken,
	});

	routes.post("/password-reset", async (context) => {
		const body = await readJson(context);
		await UserPasswordResetRequest(resetDependencies(), {
			email: String(body.email ?? ""),
		});
		return context.json({ ok: true });
	});

	routes.post("/password-reset/confirm", async (context) => {
		const body = await readJson(context);
		const newPassword = String(body.newPassword ?? "");
		if (newPassword.length < 8)
			return errorResponse(context, "passwordTooShort");
		const result = await UserPasswordResetConfirm(
			{
				users: deps.users,
				passwordResets: deps.passwordResets,
				sessionRevocations: deps.sessionRevocations,
				clock: deps.clock,
				hashToken: deps.hashCode,
				hashPassword: deps.hashPassword,
			},
			{
				email: String(body.email ?? ""),
				code: String(body.code ?? ""),
				newPassword,
			},
		);
		if (!result.ok) return errorResponse(context, "invalidCredentials", 401);
		if (deps.tenantAudit) {
			const [user] = (
				await deps.users.findAllByEmail(String(body.email ?? ""))
			).filter(
				(candidate) =>
					candidate.status === "active" && candidate.passwordHash !== null,
			);
			if (user === undefined) throw new Error("passwordResetUserMissing");
			await deps.tenantAudit(
				tenantAuditEntry(context, {
					tenantId: user.tenantId,
					userId: user.id,
					action: "passwordReset",
					targetType: "user",
					targetId: user.id,
				}),
			);
		}
		return context.json({ ok: true });
	});

	routes.get("/me/two-factor", async (context) => {
		const current = await deps.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		return context.json(
			await UserTwoFactorStatusGet(
				{ twoFactors: deps.twoFactors },
				{ userId: current.user.id },
			),
		);
	});

	routes.post("/me/two-factor/setup", async (context) => {
		const current = await deps.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const result = await UserTwoFactorSetup(
			{
				...twoFactorDependencies(),
				newTotpSecret: deps.newTotpSecret,
			},
			{
				userId: current.user.id,
				issuer: deps.issuer,
				accountName: current.user.email,
			},
		);
		if (!result.ok) return errorResponse(context, result.reason);
		return context.json({ otpAuthUri: result.otpAuthUri });
	});

	routes.post("/me/two-factor/enable", async (context) => {
		const current = await deps.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const body = await readJson(context);
		const result = await UserTwoFactorEnable(
			{
				...twoFactorDependencies(),
				newBackupCode: deps.newBackupCode,
			},
			{ userId: current.user.id, code: String(body.code ?? "") },
		);
		if (!result.ok) {
			if (result.reason === "invalidCode")
				return errorResponse(context, "invalidCredentials", 401);
			return errorResponse(context, result.reason);
		}
		return context.json({ backupCodes: result.backupCodes });
	});

	routes.post("/me/two-factor/disable", async (context) => {
		const current = await deps.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const lockout = {
			attempts: deps.twoFactorDisableAttempts,
			clock: deps.clock,
		};
		if (await UserTwoFactorDisableLocked(lockout, current.user.id))
			return errorResponse(context, "twoFactorDisableLocked");
		const body = await readJson(context);
		const result = await UserTwoFactorDisable(
			{
				...twoFactorDependencies(),
				users: deps.users,
				verifyPassword: deps.verifyPassword,
			},
			{
				userId: current.user.id,
				password: String(body.password ?? ""),
				code: String(body.code ?? ""),
			},
		);
		if (!result.ok) {
			if (result.reason === "invalidCredentials")
				await UserTwoFactorDisableFailureRecord(lockout, current.user.id);
			return errorResponse(context, result.reason);
		}
		await UserTwoFactorDisableFailuresClear(lockout, current.user.id);
		return context.json({ ok: true });
	});

	routes.post("/login/two-factor", async (context) => {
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
				secretKey: deps.secretKey,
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
