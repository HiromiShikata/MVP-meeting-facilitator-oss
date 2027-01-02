import { describe, expect, it } from "vitest";
import {
	FixedClock,
	InMemoryTenantRepository,
} from "./testing/inMemoryRepositories";
import { TenantStop } from "./TenantStop";

const nowIso = "2026-12-20T00:00:00.000Z";

describe("TenantStop", () => {
	it("records the stop instant with the stopped status", async () => {
		const tenants = new InMemoryTenantRepository([
			{
				id: "tenant-a",
				slug: "a",
				companyName: "A",
				mailDomain: null,
				retentionDays: null,
				status: "active",
			},
		]);
		await TenantStop(
			{ tenants, clock: new FixedClock(nowIso) },
			{ tenantId: "tenant-a" },
		);
		expect(await tenants.list()).toMatchObject([
			{ status: "stopped", stoppedAtIso: nowIso },
		]);
	});
});
