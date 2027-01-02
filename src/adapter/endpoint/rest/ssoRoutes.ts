import { Hono, type Context } from "hono";
import type {
	Clock,
	SessionRepository,
	TenantRepository,
	UserRepository,
} from "../../../domain/usecase/adapter-interface/repository";
import type { TenantIdentityProviderRepository } from "../../../domain/usecase/adapter-interface/repository/TenantIdentityProviderRepository";
import type { TenantSignOnRequestRepository } from "../../../domain/usecase/adapter-interface/repository/TenantSignOnRequestRepository";
import type { UsedSamlAssertionRepository } from "../../../domain/usecase/adapter-interface/repository/UsedSamlAssertionRepository";
import type {
	OpenIdConnectGateway,
	SecretCipher,
} from "../../../domain/usecase/adapter-interface/identityPorts";
import type { SamlGateway } from "../../../domain/usecase/adapter-interface/SamlGateway";
import { OpenIdConnectSignOnComplete } from "../../../domain/usecase/OpenIdConnectSignOnComplete";
import { OpenIdConnectSignOnStart } from "../../../domain/usecase/OpenIdConnectSignOnStart";
import { SamlSignOnComplete } from "../../../domain/usecase/SamlSignOnComplete";
import { SamlSignOnStart } from "../../../domain/usecase/SamlSignOnStart";
import { samlServiceProviderUrls } from "../../../domain/usecase/samlServiceProviderUrls";
import { apiUrl, ssoRoutePaths } from "../../../domain/usecase/apiPaths";
import {
	recordSignInWithSession,
	tenantAuditEntry,
	type TenantAuditRecorder,
} from "./tenantAuditRecorder";
import { type ReportProviderFailure, reportFailureTo } from "./providerFailure";

export type SsoRouteDeps = {
	tenantAudit?: TenantAuditRecorder;
	reportProviderFailure?: ReportProviderFailure;
	identityProviders: TenantIdentityProviderRepository;
	signOnRequests: TenantSignOnRequestRepository;
	usedAssertions: UsedSamlAssertionRepository;
	tenants: TenantRepository;
	users: UserRepository;
	sessions: SessionRepository;
	secretCipher: SecretCipher;
	oidcGateway: OpenIdConnectGateway;
	samlGateway: SamlGateway;
	clock: Clock;
	newSessionToken: () => string;
	randomToken: () => string;
	hashToken: (value: string) => Promise<string>;
	pkceChallenge: (codeVerifier: string) => Promise<string>;
};

const SSO_ERROR_PATH = "/login?error=sso";

const failure = (reason: string) =>
	`${SSO_ERROR_PATH}&reason=${encodeURIComponent(reason)}`;

export function createSsoRoutes(deps: SsoRouteDeps) {
	const routes = new Hono();

	const startDeps = {
		identityProviders: deps.identityProviders,
		signOnRequests: deps.signOnRequests,
		secretCipher: deps.secretCipher,
		clock: deps.clock,
		randomToken: deps.randomToken,
		hashToken: deps.hashToken,
	};

	const sessionCookie = (url: string, token: string) =>
		`facilitator_session=${token}; HttpOnly;${new URL(url).protocol === "https:" ? " Secure;" : ""} SameSite=Lax; Path=/`;

	const landingAfterLogin = async (
		context: Context,
		userId: string,
		sessionToken: string,
	) => {
		const url = context.req.url;
		const user = await deps.users.findById(userId);
		const audit = deps.tenantAudit;
		if (user !== null && audit)
			await recordSignInWithSession(deps, sessionToken, () =>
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
		const tenant = user
			? (await deps.tenants.list()).find((row) => row.id === user.tenantId)
			: undefined;
		const location = tenant
			? `/${tenant.slug}/meetings?q=&status=&organization=`
			: "/login";
		return {
			location: new URL(location, url).toString(),
			cookie: sessionCookie(url, sessionToken),
		};
	};

	routes.get(ssoRoutePaths.start, async (context) => {
		const tenant = await deps.tenants.findBySlug(
			context.req.param("tenantSlug"),
		);
		if (!tenant) return context.notFound();
		const origin = new URL(context.req.url).origin;
		const identityProvider = await deps.identityProviders.findByTenantId(
			tenant.id,
		);
		if (identityProvider?.provider.protocol === "saml") {
			const result = await SamlSignOnStart(
				{ ...startDeps, samlGateway: deps.samlGateway },
				{ tenantId: tenant.id, tenantSlug: tenant.slug, origin },
			);
			if (!result.ok) return context.redirect(failure(result.reason), 302);
			return context.redirect(result.redirectUrl, 302);
		}
		try {
			const result = await OpenIdConnectSignOnStart(
				{
					...startDeps,
					gateway: deps.oidcGateway,
					pkceChallenge: deps.pkceChallenge,
					redirectUri: apiUrl(origin, ssoRoutePaths.oidcCallback),
				},
				{ tenantId: tenant.id },
			);
			if (!result.ok) return context.redirect(failure(result.reason), 302);
			return context.redirect(result.authorizationUrl, 302);
		} catch {
			await reportFailureTo(
				deps.reportProviderFailure,
				context,
				"OpenIdConnectSignOnProviderFailure",
			);
			return context.redirect(failure("identityProviderUnavailable"), 302);
		}
	});

	routes.get(ssoRoutePaths.oidcCallback, async (context) => {
		const origin = new URL(context.req.url).origin;
		const code = context.req.query("code");
		const state = context.req.query("state");
		if (!code || !state)
			return context.redirect(failure("invalidCallback"), 302);
		let result: Awaited<ReturnType<typeof OpenIdConnectSignOnComplete>>;
		try {
			result = await OpenIdConnectSignOnComplete(
				{
					identityProviders: deps.identityProviders,
					signOnRequests: deps.signOnRequests,
					tenants: deps.tenants,
					users: deps.users,
					sessions: deps.sessions,
					secretCipher: deps.secretCipher,
					gateway: deps.oidcGateway,
					clock: deps.clock,
					newSessionToken: deps.newSessionToken,
					hashToken: deps.hashToken,
					redirectUri: apiUrl(origin, ssoRoutePaths.oidcCallback),
				},
				{ state, code },
			);
		} catch {
			await reportFailureTo(
				deps.reportProviderFailure,
				context,
				"OpenIdConnectSignOnProviderFailure",
			);
			return context.redirect(failure("identityProviderUnavailable"), 302);
		}
		if (!result.ok) {
			if (result.reason === "idTokenRejected")
				await reportFailureTo(
					deps.reportProviderFailure,
					context,
					"OpenIdConnectSignOnTokenRejected",
				);
			return context.redirect(failure(result.reason), 302);
		}
		const landing = await landingAfterLogin(
			context,
			result.userId,
			result.sessionToken,
		);
		context.header("Set-Cookie", landing.cookie);
		return context.redirect(landing.location, 302);
	});

	routes.post(ssoRoutePaths.samlAcs, async (context) => {
		const origin = new URL(context.req.url).origin;
		const form = await context.req.parseBody();
		const samlResponse = form.SAMLResponse;
		const relayState = form.RelayState;
		if (typeof samlResponse !== "string" || typeof relayState !== "string")
			return context.redirect(failure("invalidResponse"), 302);
		const result = await SamlSignOnComplete(
			{
				identityProviders: deps.identityProviders,
				signOnRequests: deps.signOnRequests,
				usedAssertions: deps.usedAssertions,
				tenants: deps.tenants,
				users: deps.users,
				sessions: deps.sessions,
				secretCipher: deps.secretCipher,
				samlGateway: deps.samlGateway,
				clock: deps.clock,
				newSessionToken: deps.newSessionToken,
				hashToken: deps.hashToken,
			},
			{ origin, relayState, samlResponseBase64: samlResponse },
		);
		if (!result.ok) {
			if (result.reason === "samlResponseRejected")
				await reportFailureTo(
					deps.reportProviderFailure,
					context,
					"SamlSignOnResponseRejected",
				);
			return context.redirect(failure(result.reason), 302);
		}
		const landing = await landingAfterLogin(
			context,
			result.userId,
			result.sessionToken,
		);
		context.header("Set-Cookie", landing.cookie);
		return context.redirect(landing.location, 302);
	});

	routes.get(ssoRoutePaths.samlMetadata, async (context) => {
		const tenant = await deps.tenants.findBySlug(
			context.req.param("tenantSlug"),
		);
		if (!tenant) return context.notFound();
		const identityProvider = await deps.identityProviders.findByTenantId(
			tenant.id,
		);
		if (identityProvider?.provider.protocol !== "saml")
			return context.notFound();
		const urls = samlServiceProviderUrls(
			new URL(context.req.url).origin,
			tenant.slug,
		);
		return context.body(
			deps.samlGateway.buildServiceProviderMetadata({
				entityId: urls.spEntityId,
				acsUrl: urls.acsUrl,
			}),
			200,
			{ "Content-Type": "application/xml; charset=utf-8" },
		);
	});

	return routes;
}
