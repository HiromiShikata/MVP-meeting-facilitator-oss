import type { Context } from "hono";
import { SignInAuditRecordFailure } from "./signInAuditRecordFailure";
import type {
	TenantAuditAction,
	TenantAuditLog,
	TenantAuditTargetType,
} from "../../../domain/entity/TenantAuditLog";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import type { SessionRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { TenantAuditLogRepository } from "../../../domain/usecase/adapter-interface/repository/TenantAuditLogRepository";
import { TenantAuditLogRecord } from "../../../domain/usecase/TenantAuditLogRecord";

export type TenantAuditEntry = Omit<TenantAuditLog, "id" | "occurredAtIso">;

export type TenantAuditRecorder = (entry: TenantAuditEntry) => Promise<void>;

export function createTenantAuditRecorder(deps: {
	auditLogs: TenantAuditLogRepository;
	clock: Clock;
	newId: () => string;
	operatorErrorNotifier?: (error: unknown) => Promise<void>;
}): TenantAuditRecorder {
	return async (entry) => {
		try {
			await TenantAuditLogRecord(deps, entry);
		} catch (error) {
			if (deps.operatorErrorNotifier !== undefined)
				try {
					await deps.operatorErrorNotifier(error);
				} catch (notificationError) {
					console.error(
						`operator notification failed: ${notificationError instanceof Error ? notificationError.name : "NonError"}`,
					);
				}
			throw error;
		}
	};
}

export async function recordSignInWithSession(
	deps: {
		sessions: SessionRepository;
		hashToken: (value: string) => Promise<string>;
	},
	sessionToken: string,
	record: () => Promise<void>,
): Promise<void> {
	try {
		await record();
	} catch (error) {
		console.error("sign-in audit record failed", error);
		await deps.sessions.deleteByTokenHash(await deps.hashToken(sessionToken));
		throw new SignInAuditRecordFailure(error);
	}
}

export function tenantAuditEntry(
	context: Context,
	input: {
		tenantId: string;
		userId: string | null;
		action: TenantAuditAction;
		targetType: TenantAuditTargetType;
		targetId: string | null;
	},
): TenantAuditEntry {
	return {
		...input,
		clientIp: context.req.header("cf-connecting-ip") ?? null,
	};
}
