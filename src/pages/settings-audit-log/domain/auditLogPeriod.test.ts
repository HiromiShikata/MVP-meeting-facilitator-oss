import { describe, expect, it } from "vitest";
import { auditLogPeriodStartIso } from "./auditLogPeriod";

describe("auditLogPeriodStartIso", () => {
	it("returns the UTC start of each period that ends now", () => {
		const nowIso = "2026-12-28T00:00:00.000Z";
		const cases: Array<{
			period: "7d" | "30d" | "90d";
			fromIso: string;
		}> = [
			{ period: "7d", fromIso: "2026-12-21T00:00:00.000Z" },
			{ period: "30d", fromIso: "2026-11-28T00:00:00.000Z" },
			{ period: "90d", fromIso: "2026-09-29T00:00:00.000Z" },
		];
		for (const { period, fromIso } of cases) {
			expect(auditLogPeriodStartIso({ period, nowIso })).toBe(fromIso);
		}
	});
});
