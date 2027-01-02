import { describe, expect, it } from "vitest";
import { RESERVED_TENANT_SLUGS } from "../entity/ReservedTenantSlug";
import type { TenantRepository } from "./adapter-interface/repository";
import { TenantCreateInputCheck } from "./TenantCreateInputCheck";

const emptyTenants: TenantRepository = {
	list: async () => [],
	findBySlug: async () => null,
	save: async () => undefined,
};

describe("reserved tenant slugs at tenant creation", () => {
	it.each(RESERVED_TENANT_SLUGS.map((slug) => [slug]))(
		"rejects the reserved slug %s",
		async (slug) =>
			expect(
				await TenantCreateInputCheck(emptyTenants, {
					slug,
					companyName: "架空商事株式会社",
				}),
			).toEqual({ ok: false, reason: "slugReserved" }),
	);
	it("accepts a slug that is not reserved", async () =>
		expect(
			await TenantCreateInputCheck(emptyTenants, {
				slug: "kakuu",
				companyName: "架空商事株式会社",
			}),
		).toEqual({ ok: true }));
});
