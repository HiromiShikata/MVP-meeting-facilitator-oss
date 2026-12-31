import type { Hono } from "hono";
import type { createAuth } from "./auth";
import type { FacilitatorDeps } from "./restTypes";
import type { FacilitatorPaidExtraDeps } from "./featureDeps";
import { createSsoRoutes } from "./ssoRoutes";
import { operatorProviderFailureReporter } from "./providerFailure";
import { apiBasePath } from "../../../domain/usecase/apiPaths";
import { createIdentityProviderRoutes } from "./identityProviderRoutes";
import { createAccountSecurityRoutes } from "./accountSecurityRoutes";
import { createSignUpRoutes } from "./signUpRoutes";
import {
	createBillingRoutes,
	createStripeWebhookRoutes,
} from "./billingRoutes";
import { createTenantAuditRoutes } from "./tenantAuditRoutes";
import { createTenantAuditRecorder } from "./tenantAuditRecorder";
import { createPlanRoutes } from "./planRoutes";
import { TenantContractStart } from "../../../domain/usecase/TenantContractStart";
import { userHasAgreedCurrentTerms } from "../../../domain/usecase/userHasAgreedCurrentTerms";

export function mountFeatureRoutes(
	app: Hono,
	deps: FacilitatorDeps,
	extra: FacilitatorPaidExtraDeps,
	auth: ReturnType<typeof createAuth>,
) {
	const paid = extra.paidSignUp;
	if (paid === null || paid === undefined) return;
	const recordAudit = createTenantAuditRecorder({
		auditLogs: extra.audit.auditLogs,
		clock: deps.clock,
		newId: extra.audit.newId,
	});
	app.route(
		apiBasePath,
		createSsoRoutes({
			tenantAudit: recordAudit,
			reportProviderFailure: operatorProviderFailureReporter(
				extra.operatorErrors,
				deps.clock,
			),
			identityProviders: extra.identity.identityProviders,
			signOnRequests: extra.identity.signOnRequests,
			usedAssertions: extra.identity.usedSamlAssertions,
			tenants: deps.tenants,
			users: deps.users,
			sessions: deps.sessions,
			secretCipher: extra.identity.secretCipher,
			oidcGateway: extra.identity.oidcGateway,
			samlGateway: extra.identity.samlGateway,
			clock: deps.clock,
			newSessionToken: deps.newSessionToken,
			randomToken: extra.identity.randomToken,
			hashToken: deps.hashToken,
			pkceChallenge: extra.identity.pkceChallenge,
		}),
	);

	app.route(
		"/api",
		createIdentityProviderRoutes({
			identityProviders: extra.identity.identityProviders,
			secretCipher: extra.identity.secretCipher,
			clock: deps.clock,
			requirePermission: async (context, permission) => {
				const current = await auth.authenticate(context);
				if (!current) return { ok: false, reason: "unauthenticated" };
				if (!(await auth.permitted(current, permission)))
					return { ok: false, reason: "forbidden" };
				return { ok: true, tenantId: current.tenant.id };
			},
		}),
	);

	app.route(
		"/api",
		createAccountSecurityRoutes({
			tenantAudit: recordAudit,
			users: deps.users,
			sessions: deps.sessions,
			sessionRevocations: extra.accountSecurity.sessionRevocations,
			tenants: deps.tenants,
			clock: deps.clock,
			hashToken: deps.hashToken,
			hashPassword: extra.accountSecurity.hashPassword,
			verifyPassword: extra.accountSecurity.verifyPassword,
			newSessionToken: deps.newSessionToken,
			passwordResets: extra.accountSecurity.passwordResets,
			twoFactors: extra.accountSecurity.twoFactors,
			challenges: extra.accountSecurity.challenges,
			mailSender: extra.accountSecurity.mailSender,
			secretKey: extra.accountSecurity.secretKey,
			issuer: extra.accountSecurity.issuer,
			newResetCode: extra.accountSecurity.newResetCode,
			newBackupCode: extra.accountSecurity.newBackupCode,
			newTotpSecret: extra.accountSecurity.newTotpSecret,
			requireAuth: auth.requireAuth,
			hashCode: extra.hashCode,
			twoFactorDisableAttempts: extra.accountSecurity.twoFactorDisableAttempts,
		}),
	);

	app.route("/api", createPlanRoutes({ plans: extra.plans }));
	app.route(
		"/api",
		createSignUpRoutes({
			auth,
			clock: deps.clock,
			sessions: deps.sessions,
			verifications: paid.signUp.verifications,
			tenants: deps.tenants,
			signUpWriter: paid.signUp.signUpWriter,
			termsDocumentVersions: paid.signUp.termsDocumentVersions,
			userTermsDocumentVersions: paid.signUp.userTermsDocumentVersions,
			contracts: {
				start: (tenantId) =>
					TenantContractStart({ contracts: extra.contracts }, tenantId),
			},
			mailSender: paid.signUp.mailSender,
			newId: paid.signUp.newId,
			newCode: paid.signUp.newCode,
			newTenantId: paid.signUp.newTenantId,
			newUserId: paid.signUp.newUserId,
			isInvitedEmailAllowed: paid.signUp.isInvitedEmailAllowed,
			newSessionToken: deps.newSessionToken,
			hashToken: deps.hashToken,
			hashCode: extra.hashCode,
			hashPassword: deps.hashPassword,
		}),
	);

	app.route(
		"/api",
		createBillingRoutes(
			{
				tenantAudit: recordAudit,
				contracts: extra.contracts,
				checkouts: paid.billing.checkouts,
				payments: paid.billing.payments,
				usages: extra.usages,
				plans: extra.plans,
				stripe: paid.billing.stripe,
				clock: deps.clock,
				newId: paid.billing.newId,
				userHasAgreedCurrentTerms: (userId) =>
					userHasAgreedCurrentTerms(
						{
							termsDocumentVersions: paid.signUp.termsDocumentVersions,
							userTermsDocumentVersions: paid.signUp.userTermsDocumentVersions,
						},
						userId,
						deps.clock.nowIso(),
					),
				requirePermission: async (context, key) =>
					auth.permitted(await auth.authenticate(context), key),
				appBaseUrl: paid.billing.appBaseUrl,
				isInvitedEmailAllowed: paid.billing.isInvitedEmailAllowed,
			},
			auth,
		),
	);

	app.route(
		"/api",
		createStripeWebhookRoutes({
			tenantAudit: recordAudit,
			webhookSecret: paid.billing.webhookSecret,
			contracts: extra.contracts,
			checkouts: paid.billing.checkouts,
			payments: paid.billing.payments,
			stripeEvents: paid.billing.stripeEvents,
			stripe: paid.billing.stripe,
			operatorErrors: extra.operatorErrors,
			clock: deps.clock,
			waitMilliseconds: (milliseconds) =>
				new Promise((resolve) => setTimeout(resolve, milliseconds)),
		}),
	);

	app.route(
		"/api",
		createTenantAuditRoutes({
			auditLogs: extra.audit.auditLogs,
			users: deps.users,
			dataExports: extra.audit.dataExports,
			tenantData: extra.audit.tenantData,
			objectStorage: extra.audit.objectStorage,
			clock: deps.clock,
			newId: extra.audit.newId,
			authorize: async (context, permission) => {
				const current = await auth.authenticate(context);
				if (!current) return { status: "unauthenticated" };
				if (!(await auth.permitted(current, permission)))
					return { status: "forbidden" };
				return {
					status: "ok",
					userId: current.user.id,
					tenantId: current.tenant.id,
				};
			},
		}),
	);
}
