import { Hono, type Context } from "hono";
import { errorResponse } from "./auth";
import {
	isTenantDataExportDownloadable,
	type TenantDataExport,
} from "../../../domain/entity/TenantDataExport";
import type { TenantAuditLog } from "../../../domain/entity/TenantAuditLog";
import type {
	Clock,
	ObjectStorage,
} from "../../../domain/usecase/adapter-interface/repository";
import type { UserRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { TenantAuditLogRepository } from "../../../domain/usecase/adapter-interface/repository/TenantAuditLogRepository";
import type { TenantDataExportRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataExportRepository";
import type { TenantDataRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataRepository";
import { TenantDataExportRequest } from "../../../domain/usecase/TenantDataExportRequest";
import {
	createTenantAuditRecorder,
	tenantAuditEntry,
} from "./tenantAuditRecorder";

export type TenantAuditPermission = "viewAuditLog" | "exportTenantData";
export type TenantAuditAuthorization =
	| { status: "ok"; userId: string; tenantId: string }
	| { status: "unauthenticated" }
	| { status: "forbidden" };
export type TenantAuditRoutesDeps = {
	auditLogs: TenantAuditLogRepository;
	/** Resolves acting-user names. Optional so the audit list works without a user lookup; when absent, userName is null. */
	users?: UserRepository;
	dataExports: TenantDataExportRepository;
	tenantData: TenantDataRepository;
	objectStorage: ObjectStorage;
	clock: Clock;
	newId: () => string;
	authorize: (
		context: Context,
		permission: TenantAuditPermission,
	) => Promise<TenantAuditAuthorization>;
};

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const parseIsoQuery = (
	value: string | undefined,
): string | null | "invalid" => {
	if (value === undefined) return null;
	const time = Date.parse(value);
	return Number.isNaN(time) ? "invalid" : new Date(time).toISOString();
};

const parseLimit = (value: string | undefined): number | null => {
	if (value === undefined) return DEFAULT_LIMIT;
	if (!/^\d+$/.test(value)) return null;
	const limit = Number(value);
	return limit >= 1 && limit <= MAX_LIMIT ? limit : null;
};

const auditLogJson = (log: TenantAuditLog, userName: string | null) => ({
	id: log.id,
	userId: log.userId,
	userName,
	action: log.action,
	targetType: log.targetType,
	targetId: log.targetId,
	occurredAtIso: log.occurredAtIso,
	clientIp: log.clientIp,
});

const exportSummaryJson = (dataExport: TenantDataExport) => ({
	id: dataExport.id,
	status: dataExport.status,
	requestedByUserId: dataExport.requestedByUserId,
	requestedAtIso: dataExport.requestedAtIso,
	expiresAtIso: dataExport.expiresAtIso,
});

export function createTenantAuditRoutes(deps: TenantAuditRoutesDeps) {
	const routes = new Hono();

	const recordAudit = createTenantAuditRecorder({
		auditLogs: deps.auditLogs,
		clock: deps.clock,
		newId: deps.newId,
	});
	const recordDownload = (
		context: Context,
		tenantUser: { userId: string; tenantId: string },
		dataExportId: string,
	) =>
		recordAudit(
			tenantAuditEntry(context, {
				tenantId: tenantUser.tenantId,
				userId: tenantUser.userId,
				action: "dataExportDownload",
				targetType: "dataExport",
				targetId: dataExportId,
			}),
		);

	// The name is joined on the server and only taken from the same tenant;
	// a user id that has no row in that tenant maps to null.
	const actorNamesInTenant = async (
		items: TenantAuditLog[],
		tenantId: string,
	): Promise<Map<string, string>> => {
		if (!deps.users) return new Map();
		const users = deps.users;
		const userIds = [
			...new Set(
				items
					.map((log) => log.userId)
					.filter((userId): userId is string => userId !== null),
			),
		];
		const entries = await Promise.all(
			userIds.map(async (userId) => {
				const user = await users.findById(userId);
				return user !== null && user.tenantId === tenantId
					? ([userId, user.name] as const)
					: null;
			}),
		);
		return new Map(
			entries.filter(
				(entry): entry is readonly [string, string] => entry !== null,
			),
		);
	};

	const guard = async (context: Context, permission: TenantAuditPermission) => {
		const who = await deps.authorize(context, permission);
		if (who.status === "unauthenticated")
			return { response: errorResponse(context, "invalidCredentials", 401) };
		if (who.status === "forbidden")
			return { response: errorResponse(context, "forbidden", 403) };
		return { who };
	};

	routes.get("/tenant/audit-logs", async (context) => {
		const guarded = await guard(context, "viewAuditLog");
		if ("response" in guarded) return guarded.response;
		const from = parseIsoQuery(context.req.query("from"));
		const to = parseIsoQuery(context.req.query("to"));
		const limit = parseLimit(context.req.query("limit"));
		if (from === "invalid" || to === "invalid" || limit === null)
			return errorResponse(context, "invalidQuery", 422);
		const userId = context.req.query("userId") ?? null;
		const afterId = context.req.query("cursor") ?? null;
		const logs = await deps.auditLogs.list({
			tenantId: guarded.who.tenantId,
			fromIso: from,
			toIso: to,
			userId,
			afterId,
			limit: limit + 1,
		});
		const items = logs.slice(0, limit);
		const userNames = await actorNamesInTenant(items, guarded.who.tenantId);
		return context.json({
			items: items.map((log) =>
				auditLogJson(
					log,
					log.userId === null ? null : (userNames.get(log.userId) ?? null),
				),
			),
			nextCursor:
				logs.length > limit ? (items[items.length - 1]?.id ?? null) : null,
		});
	});

	routes.post("/tenant/data-exports", async (context) => {
		const guarded = await guard(context, "exportTenantData");
		if ("response" in guarded) return guarded.response;
		const dataExport = await TenantDataExportRequest(
			{
				tenantData: deps.tenantData,
				dataExports: deps.dataExports,
				objectStorage: deps.objectStorage,
				clock: deps.clock,
				newId: deps.newId,
			},
			{ tenantId: guarded.who.tenantId, requestedByUserId: guarded.who.userId },
		);
		return context.json(
			{
				id: dataExport.id,
				status: dataExport.status,
				requestedAtIso: dataExport.requestedAtIso,
				expiresAtIso: dataExport.expiresAtIso,
			},
			201,
		);
	});

	routes.get("/tenant/data-exports", async (context) => {
		const guarded = await guard(context, "exportTenantData");
		if ("response" in guarded) return guarded.response;
		const exports = await deps.dataExports.listByTenant(guarded.who.tenantId);
		return context.json({ items: exports.map(exportSummaryJson) });
	});

	routes.get("/tenant/data-exports/:id/download", async (context) => {
		const guarded = await guard(context, "exportTenantData");
		if ("response" in guarded) return guarded.response;
		const dataExport = await deps.dataExports.findById(
			guarded.who.tenantId,
			context.req.param("id"),
		);
		if (dataExport === null) return errorResponse(context, "notFound", 404);
		const nowIso = deps.clock.nowIso();
		if (dataExport.status !== "ready")
			return errorResponse(context, "exportNotReady", 409);
		if (!isTenantDataExportDownloadable(dataExport, nowIso))
			return errorResponse(context, "exportExpired", 410);
		const object = await deps.objectStorage.get(
			dataExport.objectKey ?? "",
			null,
		);
		if (object === null) return errorResponse(context, "notFound", 404);
		await recordDownload(context, guarded.who, dataExport.id);
		return new Response(object.body, {
			status: 200,
			headers: {
				"content-type": "application/json",
				"content-disposition": `attachment; filename="tenant-export-${dataExport.id}.json"`,
			},
		});
	});

	routes.get("/tenant/data-exports/:id/files/:index", async (context) => {
		const guarded = await guard(context, "exportTenantData");
		if ("response" in guarded) return guarded.response;
		const dataExport = await deps.dataExports.findById(
			guarded.who.tenantId,
			context.req.param("id"),
		);
		if (dataExport === null) return errorResponse(context, "notFound", 404);
		if (dataExport.status !== "ready")
			return errorResponse(context, "exportNotReady", 409);
		if (!isTenantDataExportDownloadable(dataExport, deps.clock.nowIso()))
			return errorResponse(context, "exportExpired", 410);
		const index = context.req.param("index");
		if (!/^\d+$/.test(index)) return errorResponse(context, "notFound", 404);
		const manifestObject = await deps.objectStorage.get(
			dataExport.objectKey ?? "",
			null,
		);
		if (manifestObject === null) return errorResponse(context, "notFound", 404);
		const manifest = (await new Response(manifestObject.body).json()) as {
			files?: Array<{ index: number; key: string }>;
		};
		const entry = (manifest.files ?? []).find(
			(file) => file.index === Number(index),
		);
		if (entry === undefined) return errorResponse(context, "notFound", 404);
		const object = await deps.objectStorage.get(entry.key, null);
		if (object === null) return errorResponse(context, "notFound", 404);
		await recordDownload(context, guarded.who, dataExport.id);
		return new Response(object.body, {
			status: 200,
			headers: {
				"content-type": object.contentType,
				"content-length": String(object.sizeBytes),
				"content-disposition": `attachment; filename="tenant-export-${dataExport.id}-file-${index}"`,
			},
		});
	});

	routes.get("/tenant/data-exports/:id/files", async (context) => {
		const guarded = await guard(context, "exportTenantData");
		if ("response" in guarded) return guarded.response;
		const dataExport = await deps.dataExports.findById(
			guarded.who.tenantId,
			context.req.param("id"),
		);
		if (dataExport === null) return errorResponse(context, "notFound", 404);
		if (dataExport.status !== "ready")
			return errorResponse(context, "exportNotReady", 409);
		if (!isTenantDataExportDownloadable(dataExport, deps.clock.nowIso()))
			return errorResponse(context, "exportExpired", 410);
		const manifestObject = await deps.objectStorage.get(
			dataExport.objectKey ?? "",
			null,
		);
		if (manifestObject === null) return errorResponse(context, "notFound", 404);
		const manifest = (await new Response(manifestObject.body).json()) as {
			files?: Array<{ index: number; key: string }>;
		};
		const items = await Promise.all(
			(manifest.files ?? []).map(async (file) => {
				const object = await deps.objectStorage.get(file.key, null);
				if (object !== null) await object.body.cancel();
				return {
					index: file.index,
					name: `tenant-export-${dataExport.id}-file-${file.index}`,
					sizeBytes: object?.sizeBytes ?? null,
				};
			}),
		);
		return context.json({ items });
	});

	return routes;
}
