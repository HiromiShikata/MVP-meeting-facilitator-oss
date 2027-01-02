import { Hono } from "hono";
import type { createAuth } from "./auth";
import { errorResponse, readJson } from "./auth";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type {
	SessionRepository,
	TenantRepository,
} from "../../../domain/usecase/adapter-interface/repository";
import type { TenantSignUpWriter } from "../../../domain/usecase/adapter-interface/repository/TenantSignUpWriter";
import type { TermsDocumentVersionRepository } from "../../../domain/usecase/adapter-interface/repository/TermsDocumentVersionRepository";
import type { UserEmailVerificationRepository } from "../../../domain/usecase/adapter-interface/repository/UserEmailVerificationRepository";
import type { UserTermsDocumentVersionRepository } from "../../../domain/usecase/adapter-interface/repository/UserTermsDocumentVersionRepository";
import { isEmailAddressFormat } from "../../../domain/entity/EmailAddress";
import { UserEmailVerificationCreate } from "../../../domain/usecase/UserEmailVerificationCreate";
import { UserEmailVerificationVerify } from "../../../domain/usecase/UserEmailVerificationVerify";
import { TenantSignUpCreate } from "../../../domain/usecase/TenantSignUpCreate";
import { TermsCurrentVersionsFind } from "../../../domain/usecase/TermsCurrentVersionsFind";
import { UserTermsDocumentVersionCreate } from "../../../domain/usecase/UserTermsDocumentVersionCreate";

const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;

export type SignUpRouteDeps = {
	isInvitedEmailAllowed?: (email: string) => boolean;
	auth: ReturnType<typeof createAuth>;
	clock: Clock;
	sessions: SessionRepository;
	verifications: UserEmailVerificationRepository;
	tenants: TenantRepository;
	signUpWriter: TenantSignUpWriter;
	termsDocumentVersions: TermsDocumentVersionRepository;
	userTermsDocumentVersions: UserTermsDocumentVersionRepository;
	contracts: { start: (tenantId: string) => Promise<void> };
	mailSender: MailSender;
	newId: () => string;
	newCode: () => string;
	newTenantId: () => string;
	newUserId: () => string;
	newSessionToken: () => string;
	hashToken: (value: string) => Promise<string>;
	hashCode: (value: string) => Promise<string>;
	hashPassword: (value: string) => Promise<string>;
};

const invitedSignUpRefused = (context: Parameters<typeof errorResponse>[0]) =>
	context.json(
		{ error: { message: "現在、新規のお申し込みを受け付けていません。" } },
		403,
	);

function readString(body: Record<string, unknown>, key: string) {
	const value = body[key];
	return typeof value === "string" ? value : "";
}

function readStringArray(body: Record<string, unknown>, key: string) {
	const value = body[key];
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

export function createSignUpRoutes(deps: SignUpRouteDeps) {
	const routes = new Hono();

	routes.post("/sign-up/email", async (context) => {
		const body = await readJson(context);
		const email = readString(body, "email").trim().toLowerCase();
		if (deps.isInvitedEmailAllowed && !deps.isInvitedEmailAllowed(email))
			return invitedSignUpRefused(context);
		if (!isEmailAddressFormat(email))
			return errorResponse(context, "invalidEmail", 422);
		const result = await UserEmailVerificationCreate(
			{
				verifications: deps.verifications,
				mailSender: deps.mailSender,
				clock: deps.clock,
				newId: deps.newId,
				newCode: deps.newCode,
				hashCode: (code) => deps.hashCode(`${email}\n${code}`),
			},
			{ email },
		);
		if (!result.ok) return errorResponse(context, result.reason, 429);
		return context.json({ ok: true });
	});

	routes.post("/sign-up/email/verify", async (context) => {
		const body = await readJson(context);
		const email = readString(body, "email").trim().toLowerCase();
		if (deps.isInvitedEmailAllowed && !deps.isInvitedEmailAllowed(email))
			return invitedSignUpRefused(context);
		const result = await UserEmailVerificationVerify(
			{
				verifications: deps.verifications,
				clock: deps.clock,
				hashCode: (code) => deps.hashCode(`${email}\n${code}`),
			},
			{ email, code: readString(body, "code") },
		);
		if (!result.ok) return errorResponse(context, result.reason, 422);
		return context.json({
			ok: true,
			userEmailVerificationId: result.userEmailVerificationId,
		});
	});

	routes.post("/sign-up/tenant", async (context) => {
		const body = await readJson(context);
		const userId = deps.newUserId();
		const email = readString(body, "email").trim().toLowerCase();
		if (deps.isInvitedEmailAllowed && !deps.isInvitedEmailAllowed(email))
			return invitedSignUpRefused(context);
		const result = await TenantSignUpCreate(
			{
				verifications: deps.verifications,
				tenants: deps.tenants,
				signUpWriter: deps.signUpWriter,
				termsDocumentVersions: deps.termsDocumentVersions,
				contracts: deps.contracts,
				clock: deps.clock,
				newTenantId: deps.newTenantId,
				newUserId: () => userId,
				hashPassword: deps.hashPassword,
			},
			{
				userEmailVerificationId: readString(body, "userEmailVerificationId"),
				email,
				companyName: readString(body, "companyName"),
				slug: readString(body, "slug"),
				name: readString(body, "name"),
				password: readString(body, "password"),
				agreedTermsDocumentVersionIds: readStringArray(
					body,
					"agreedTermsDocumentVersionIds",
				),
			},
		);
		if (!result.ok) return errorResponse(context, result.reason, 422);
		const sessionToken = deps.newSessionToken();
		await deps.sessions.save({
			tokenHash: await deps.hashToken(sessionToken),
			userId,
			tenantId: result.tenantId,
			expiresAtIso: new Date(
				Date.parse(deps.clock.nowIso()) + SESSION_LIFETIME_MS,
			).toISOString(),
		});
		context.header(
			"Set-Cookie",
			`facilitator_session=${sessionToken}; HttpOnly;${new URL(context.req.url).protocol === "https:" ? " Secure;" : ""} SameSite=Lax; Path=/`,
		);
		return context.json({ ok: true, tenantId: result.tenantId });
	});

	routes.get("/terms/current", async (context) => {
		const versions = await TermsCurrentVersionsFind(
			deps.termsDocumentVersions,
			deps.clock.nowIso(),
		);
		if (!versions) return errorResponse(context, "notFound", 404);
		return context.json({
			versions: versions.map((version) => ({
				id: version.id,
				kind: version.kind,
				markdownBody: version.markdownBody,
				effectiveFromIso: version.effectiveFromIso,
			})),
		});
	});

	routes.post("/terms/agreements", async (context) => {
		const current = await deps.auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const body = await readJson(context);
		const result = await UserTermsDocumentVersionCreate(
			{
				termsDocumentVersions: deps.termsDocumentVersions,
				userTermsDocumentVersions: deps.userTermsDocumentVersions,
				clock: deps.clock,
			},
			{
				userId: current.user.id,
				termsDocumentVersionIds: readStringArray(
					body,
					"termsDocumentVersionIds",
				),
			},
		);
		if (!result.ok) return errorResponse(context, result.reason, 422);
		return context.json({ ok: true });
	});

	return routes;
}
