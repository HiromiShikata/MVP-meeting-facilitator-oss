import { describe, expect, it } from "vitest";
import type { TenantAuditLog } from "../entity/TenantAuditLog";
import { TenantAuditLogRecord } from "./TenantAuditLogRecord";
import { FixedClock, InMemoryTenantAuditLogRepository } from "./testDoubles";

describe("TenantAuditLogRecord", () => {
	const cases: Array<{
		name: string;
		input: Parameters<typeof TenantAuditLogRecord>[1];
	}> = [
		{
			name: "with a target id",
			input: {
				tenantId: "tenant-a",
				userId: "user-1",
				action: "roleUpdate",
				targetType: "role",
				targetId: "role-9",
				clientIp: "203.0.113.7",
			},
		},
		{
			name: "without a target id or client address",
			input: {
				tenantId: "tenant-a",
				userId: "user-1",
				action: "dataExportRequest",
				targetType: "dataExport",
				targetId: null,
				clientIp: null,
			},
		},
	];

	it.each(cases)(
		"appends one entry holding only audit fields $name",
		async ({ input }) => {
			const repository = new InMemoryTenantAuditLogRepository();
			const clock = new FixedClock("2026-12-28T01:02:03.000Z");
			const saved = await TenantAuditLogRecord(
				{ auditLogs: repository, clock, newId: () => "log-1" },
				input,
			);
			const expected: TenantAuditLog = {
				id: "log-1",
				occurredAtIso: "2026-12-28T01:02:03.000Z",
				...input,
			};
			expect(saved).toEqual(expected);
			expect(repository.logs).toEqual([expected]);
			expect(Object.keys(repository.logs[0] ?? {}).sort()).toEqual([
				"action",
				"clientIp",
				"id",
				"occurredAtIso",
				"targetId",
				"targetType",
				"tenantId",
				"userId",
			]);
		},
	);
});
