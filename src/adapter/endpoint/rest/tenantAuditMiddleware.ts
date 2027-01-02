import type { Context, MiddlewareHandler } from "hono";
import type {
	TenantAuditAction,
	TenantAuditTargetType,
} from "../../../domain/entity/TenantAuditLog";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const ROUTE_ACTIONS: Record<
	string,
	{ action: TenantAuditAction; targetType: TenantAuditTargetType }
> = {
	"PUT /api/me": { action: "profileUpdate", targetType: "user" },
	"POST /api/users": { action: "userCreate", targetType: "user" },
	"POST /api/users/csv": { action: "userImport", targetType: "user" },
	"PUT /api/users/:id": { action: "userUpdate", targetType: "user" },
	"PUT /api/users/:id/status": {
		action: "userStatusUpdate",
		targetType: "user",
	},
	"PUT /api/users/:id/grants": {
		action: "userGrantsUpdate",
		targetType: "user",
	},
	"POST /api/organizations/csv": {
		action: "organizationImport",
		targetType: "organization",
	},
	"POST /api/roles": { action: "roleCreate", targetType: "role" },
	"PUT /api/roles/:id": { action: "roleUpdate", targetType: "role" },
	"DELETE /api/roles/:id": { action: "roleDelete", targetType: "role" },
	"POST /api/invitations/accept": {
		action: "invitationAccept",
		targetType: "invitation",
	},
	"PUT /api/tenant": { action: "tenantSettingsUpdate", targetType: "tenant" },
	"PUT /api/:tenantSlug/settings/tenant": {
		action: "tenantSettingsUpdate",
		targetType: "tenant",
	},
	"PUT /api/meetings/:id/facilitator": {
		action: "meetingFacilitatorUpdate",
		targetType: "meeting",
	},
	"PUT /api/meetings/:id/minutes": {
		action: "meetingMinutesUpdate",
		targetType: "meeting",
	},
	"POST /api/meetings/:id/minutes/draft": {
		action: "meetingMinutesDraftGenerate",
		targetType: "meeting",
	},
	"DELETE /api/meetings/:id/records": {
		action: "meetingRecordsDelete",
		targetType: "meeting",
	},
	"POST /api/facilitators": {
		action: "facilitatorCreate",
		targetType: "facilitator",
	},
	"PUT /api/facilitators/:id": {
		action: "facilitatorUpdate",
		targetType: "facilitator",
	},
	"PUT /api/facilitators/:id/images/:kind": {
		action: "facilitatorImageUpdate",
		targetType: "facilitator",
	},
	"POST /api/facilitators/:id/voice-preview": {
		action: "facilitatorVoicePreviewCreate",
		targetType: "facilitator",
	},
	"POST /api/logout": { action: "logout", targetType: "session" },
	"POST /api/tenant/data-exports": {
		action: "dataExportRequest",
		targetType: "dataExport",
	},
	"POST /api/me/two-factor/enable": {
		action: "twoFactorEnable",
		targetType: "user",
	},
	"POST /api/me/two-factor/disable": {
		action: "twoFactorDisable",
		targetType: "user",
	},
	"PUT /api/tenant/identity-provider": {
		action: "identityProviderUpdate",
		targetType: "identityProvider",
	},
	"DELETE /api/tenant/identity-provider": {
		action: "identityProviderDelete",
		targetType: "identityProvider",
	},
};

const SELF_RECORDED_ROUTES = new Set([
	"PUT /api/me",
	"POST /api/me/two-factor/setup",
	"POST /api/billing/checkout",
	"POST /api/billing/portal",
	"POST /api/billing/cancel",
	"POST /api/billing/cancel/withdraw",
	"POST /api/terms/agreements",
	"POST /api/invitations/accept",
]);

export function isTenantAuditExempt(method: string, routePath: string) {
	if (routePath === "/api/admin" || routePath.startsWith("/api/admin/"))
		return true;
	return SELF_RECORDED_ROUTES.has(`${method} ${routePath}`);
}

const ROUTE_ENTRIES = Object.entries(ROUTE_ACTIONS).map(([key, value]) => {
	const [method, pattern] = key.split(" ");
	return { method, segments: (pattern ?? "").split("/"), value };
});

export function matchTenantAuditRoute(method: string, path: string) {
	const parts = path.split("/");
	let best: {
		score: number;
		params: Record<string, string>;
		action: TenantAuditAction;
		targetType: TenantAuditTargetType;
	} | null = null;
	for (const entry of ROUTE_ENTRIES) {
		if (entry.method !== method || entry.segments.length !== parts.length)
			continue;
		const params: Record<string, string> = {};
		let score = 0;
		let matches = true;
		entry.segments.forEach((segment, index) => {
			const part = parts[index] ?? "";
			if (segment.startsWith(":")) params[segment.slice(1)] = part;
			else if (segment === part) score += 1;
			else matches = false;
		});
		if (matches && (best === null || score > best.score))
			best = { score, params, ...entry.value };
	}
	return best;
}

export function tenantAuditActionFor(method: string, routePath: string) {
	const match = matchTenantAuditRoute(method, routePath);
	return match === null
		? null
		: { action: match.action, targetType: match.targetType };
}

export function createTenantAuditLogMiddleware(deps: {
	authenticate: (
		context: Context,
	) => Promise<{ userId: string; tenantId: string } | null>;
	recordAudit: (input: {
		tenantId: string;
		userId: string;
		action: TenantAuditAction;
		targetType: TenantAuditTargetType;
		targetId: string | null;
		clientIp: string | null;
	}) => Promise<void>;
	reportUnmappedMutation: (input: {
		method: string;
		routePath: string;
	}) => Promise<void>;
	isExempt?: (method: string, routePath: string) => boolean;
}): MiddlewareHandler {
	return async (context, next) => {
		const method = context.req.method;
		if (!MUTATING_METHODS.has(method)) return next();
		const who = await deps.authenticate(context);
		await next();
		const status = context.res.status;
		if (who === null || status < 200 || status >= 300) return;
		const path = context.req.path;
		if (deps.isExempt?.(method, path)) return;
		const match = matchTenantAuditRoute(method, path);
		if (match === null) {
			await deps.reportUnmappedMutation({ method, routePath: path });
			return;
		}
		await deps.recordAudit({
			tenantId: who.tenantId,
			userId: who.userId,
			action: match.action,
			targetType: match.targetType,
			targetId: match.params.id ?? null,
			clientIp: context.req.header("cf-connecting-ip") ?? null,
		});
	};
}
