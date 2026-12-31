import { facilitatorApiClient } from "../../../../adapter/repository/http/facilitatorApiClient";
import type {
	AuditActionKey,
	AuditTargetTypeKey,
} from "../../domain/auditLogLabel";

export type AuditLogItem = {
	id: string;
	userId: string | null;
	/** Display name of the acting user, joined on the server in the same tenant. null when no user row exists. */
	userName: string | null;
	action: AuditActionKey;
	targetType: AuditTargetTypeKey;
	targetId: string | null;
	occurredAtIso: string;
	clientIp: string | null;
};

export type AuditLogPage = {
	items: AuditLogItem[];
	nextCursor: string | null;
};

export const auditLogPageSize = 50;

export function listAuditLogs(input: {
	fromIso: string;
	userId: string | null;
	cursor: string | null;
}) {
	const params = new URLSearchParams({
		from: input.fromIso,
		limit: String(auditLogPageSize),
	});
	if (input.userId) params.set("userId", input.userId);
	if (input.cursor) params.set("cursor", input.cursor);
	return facilitatorApiClient<AuditLogPage>(
		`/tenant/audit-logs?${params.toString()}`,
	);
}

export const listUsersForAuditFilter = () =>
	facilitatorApiClient<{ users: Array<{ id: string; name: string }> }>(
		"/users?limit=500",
	);
