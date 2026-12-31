import { Hono } from "hono";
import { UserLogin } from "../../../domain/usecase/UserLogin";
import { UserLogout } from "../../../domain/usecase/UserLogout";
import { errorResponse, readCookieToken, readJson } from "./auth";
import type { FacilitatorDeps } from "./restTypes";
import { UserGoogleLogin } from "../../../domain/usecase/UserGoogleLogin";
import type { GoogleIdentity } from "../../../domain/usecase/adapter-interface/repository";
import { type ReportProviderFailure, reportFailureTo } from "./providerFailure";
import {
	recordSignInWithSession,
	tenantAuditEntry,
	type TenantAuditRecorder,
} from "./tenantAuditRecorder";
import {
	UserLoginChallengeCreate,
	type LoginChallengeDependencies,
} from "../../../domain/usecase/UserLoginChallengeCreate";

export type AuthRouteDeps = FacilitatorDeps & {
	loginChallenge: LoginChallengeDependencies;
	paidSignUpEnabled: boolean;
	paidSignUpInvited?: boolean;
	tenantAudit?: TenantAuditRecorder;
	reportProviderFailure?: ReportProviderFailure;
};

const googleStateCookie = "facilitator_google_state";
const googleVerifierCookie = "facilitator_google_verifier";
const challengeCookie = "facilitator_login_challenge";

function randomUrlValue(byteLength: number) {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");
}

function readCookie(
	context: Parameters<typeof readCookieToken>[0],
	name: string,
) {
	return (
		(context.req.header("cookie") ?? "").match(
			new RegExp(`(?:^|[;,]\\s*)${name}=([^;,]+)`),
		)?.[1] ?? null
	);
}

function isGoogleConfigured(deps: FacilitatorDeps) {
	return Boolean(deps.googleOAuth?.clientId && deps.googleOAuth.clientSecret);
}

export function createAuthRoutes(deps: AuthRouteDeps) {
	const routes = new Hono();

	routes.post("/login", async (context) => {
		const body = await readJson(context);
		const input = {
			email: String(body.email ?? ""),
			password: String(body.password ?? ""),
		};
		const result = await UserLogin(
			{
				users: deps.users,
				sessions: deps.sessions,
				tenants: deps.tenants,
				clock: deps.clock,
				newSessionToken: deps.newSessionToken,
				hashToken: deps.hashToken,
				verifyPassword: deps.verifyPassword,
				secondFactorChallenge: (user) =>
					UserLoginChallengeCreate(deps.loginChallenge, user.id, user.tenantId),
			},
			input,
		);

		if (!result.ok) {
			if (deps.tenantAudit)
				for (const user of await deps.users.findAllByEmail(input.email))
					await deps.tenantAudit(
						tenantAuditEntry(context, {
							tenantId: user.tenantId,
							userId: user.id,
							action: "signInFailed",
							targetType: "user",
							targetId: user.id,
						}),
					);
			if (
				result.reason === "tenantStopped" ||
				result.reason === "userSuspended"
			)
				return errorResponse(context, "invalidCredentials", 401);
			return errorResponse(context, result.reason);
		}
		if ("challengeToken" in result)
			return context.json({
				ok: true,
				twoFactorRequired: true,
				challengeToken: result.challengeToken,
			});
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
		context.header(
			"Set-Cookie",
			`facilitator_session=${result.sessionToken}; HttpOnly;${new URL(context.req.url).protocol === "https:" ? " Secure;" : ""} SameSite=Lax; Path=/`,
		);
		return context.json({ ok: true });
	});

	routes.get("/auth/config", (context) =>
		context.json({
			googleLogin: isGoogleConfigured(deps),
			...(deps.paidSignUpEnabled ? { paidSignUpEnabled: true } : {}),
			...(deps.paidSignUpInvited ? { paidSignUpInvited: true } : {}),
		}),
	);

	routes.get("/auth/google", async (context) => {
		if (!isGoogleConfigured(deps) || !deps.googleOAuth)
			return context.notFound();
		const state = randomUrlValue(32);
		const verifier = randomUrlValue(32);
		const digest = await crypto.subtle.digest(
			"SHA-256",
			new TextEncoder().encode(verifier),
		);
		const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
			.replaceAll("+", "-")
			.replaceAll("/", "_")
			.replaceAll("=", "");
		const redirectUri = `${new URL(context.req.url).origin}/api/auth/google/callback`;
		const location = new URL("https://accounts.google.com/o/oauth2/v2/auth");
		location.search = new URLSearchParams({
			client_id: deps.googleOAuth.clientId,
			redirect_uri: redirectUri,
			response_type: "code",
			scope: "openid email",
			state,
			code_challenge: challenge,
			code_challenge_method: "S256",
		}).toString();
		const cookieOptions = "HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=300";
		context.header(
			"Set-Cookie",
			`${googleStateCookie}=${state}; ${cookieOptions}`,
		);
		context.header(
			"Set-Cookie",
			`${googleVerifierCookie}=${verifier}; ${cookieOptions}`,
			{ append: true },
		);
		return context.redirect(location.toString(), 302);
	});

	routes.get("/auth/google/callback", async (context) => {
		if (!isGoogleConfigured(deps) || !deps.googleOAuth) {
			await reportFailureTo(
				deps.reportProviderFailure,
				context,
				"GoogleSignInConfigurationError",
			);
			return context.redirect("/login?error=google", 302);
		}
		const code = context.req.query("code");
		const state = context.req.query("state");
		const expectedState = readCookie(context, googleStateCookie);
		const verifier = readCookie(context, googleVerifierCookie);
		if (
			!code ||
			!state ||
			!expectedState ||
			state !== expectedState ||
			!verifier
		)
			return context.redirect("/login?error=google", 302);
		let identity: GoogleIdentity;
		try {
			identity = await deps.googleOAuth.identityRepository.exchangeCode({
				code,
				codeVerifier: verifier,
				clientId: deps.googleOAuth.clientId,
				clientSecret: deps.googleOAuth.clientSecret,
				redirectUri: `${new URL(context.req.url).origin}/api/auth/google/callback`,
			});
		} catch {
			await reportFailureTo(
				deps.reportProviderFailure,
				context,
				"GoogleSignInProviderFailure",
			);
			return context.redirect("/login?error=google", 302);
		}
		const user = (await deps.users.findAllByEmail(identity.email)).find(
			(value) => value.status === "active",
		);
		if (!identity.emailVerified || !user)
			return context.redirect("/login?error=google", 302);
		const result = await UserGoogleLogin(
			{
				users: deps.users,
				sessions: deps.sessions,
				tenants: deps.tenants,
				clock: deps.clock,
				newSessionToken: deps.newSessionToken,
				hashToken: deps.hashToken,
				secondFactorChallenge: (googleUser) =>
					UserLoginChallengeCreate(
						deps.loginChallenge,
						googleUser.id,
						googleUser.tenantId,
					),
			},
			user.id,
		);
		if (!result.ok) return context.redirect("/login?error=google", 302);
		if ("challengeToken" in result) {
			context.header(
				"Set-Cookie",
				`${challengeCookie}=${result.challengeToken}; HttpOnly; ${new URL(context.req.url).protocol === "https:" ? "Secure; " : ""}SameSite=Lax; Path=/api; Max-Age=300`,
			);
			return context.redirect(
				new URL("/login?twoFactor=1", context.req.url).toString(),
				302,
			);
		}
		const audit = deps.tenantAudit;
		if (audit)
			await recordSignInWithSession(deps, result.sessionToken, () =>
				audit(
					tenantAuditEntry(context, {
						tenantId: user.tenantId,
						userId: user.id,
						action: "signIn",
						targetType: "user",
						targetId: user.id,
					}),
				),
			);
		context.header(
			"Set-Cookie",
			`facilitator_session=${result.sessionToken}; HttpOnly;${new URL(context.req.url).protocol === "https:" ? " Secure;" : ""} SameSite=Lax; Path=/`,
		);
		return context.redirect(
			new URL(
				`/${result.tenantSlug}/meetings?q=&status=&organization=`,
				context.req.url,
			).toString(),
			302,
		);
	});

	routes.post("/logout", async (context) => {
		const token = readCookieToken(context);
		if (token) {
			await UserLogout(
				{ sessions: deps.sessions, hashToken: deps.hashToken },
				{ sessionToken: token },
			);
		}
		context.header(
			"Set-Cookie",
			"facilitator_session=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax; Path=/",
		);
		return context.body(null, 204);
	});

	return routes;
}
