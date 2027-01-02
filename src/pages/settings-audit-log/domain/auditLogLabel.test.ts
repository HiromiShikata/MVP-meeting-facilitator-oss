import { describe, expect, it } from "vitest";
import {
	TENANT_AUDIT_ACTIONS,
	TENANT_AUDIT_TARGET_TYPES,
} from "../../../domain/entity/TenantAuditLog";
import {
	AUDIT_ACTION_KEYS,
	auditActionLabel,
	auditTargetTypeLabel,
} from "./auditLogLabel";

describe("auditLogLabel", () => {
	it("gives the Japanese label of each audit action and target type", () => {
		const cases: Array<{ action: string; expected: string }> = [
			{ action: "dataExportRequest", expected: "データをエクスポート" },
			{ action: "roleUpdate", expected: "ロールを更新" },
			{ action: "tenantSettingsUpdate", expected: "テナント設定を更新" },
			{ action: "logout", expected: "ログアウト" },
			{ action: "signIn", expected: "サインイン" },
			{ action: "userCreate", expected: "利用者を作成・招待" },
			{ action: "contractPaymentFailed", expected: "支払いに失敗" },
		];
		for (const { action, expected } of cases) {
			expect(
				auditActionLabel(action as (typeof AUDIT_ACTION_KEYS)[number]),
			).toBe(expected);
		}
		expect(auditTargetTypeLabel("organization")).toBe("組織");
		expect(auditTargetTypeLabel("dataExport")).toBe("データのエクスポート");
	});

	it("labels every action and target type the server records", () => {
		for (const action of TENANT_AUDIT_ACTIONS) {
			expect(auditActionLabel(action)).toBe(auditActionLabel(action).trim());
			expect(auditActionLabel(action).length).toBeGreaterThan(0);
		}
		for (const targetType of TENANT_AUDIT_TARGET_TYPES) {
			expect(auditTargetTypeLabel(targetType).length).toBeGreaterThan(0);
		}
	});

	it("has a non-empty label for every audit action key", () => {
		for (const action of AUDIT_ACTION_KEYS) {
			expect(auditActionLabel(action).length).toBeGreaterThan(0);
		}
	});
});
