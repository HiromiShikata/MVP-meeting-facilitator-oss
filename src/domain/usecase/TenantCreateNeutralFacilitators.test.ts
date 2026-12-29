import { describe, expect, it } from "vitest";
import { TenantCreate } from "./TenantCreate";
import { PERMISSION_KEYS } from "../entity/Permission";
import {
	FixedClock,
	InMemoryMeetingFacilitatorRepository,
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemoryTenantRepository,
} from "./testing/inMemoryRepositories";

const clock = new FixedClock("2026-01-01T00:00:00.000Z");

const createDeps = () => {
	const tenants = new InMemoryTenantRepository();
	const roles = new InMemoryRoleRepository();
	const organizations = new InMemoryOrganizationRepository();
	const facilitators = new InMemoryMeetingFacilitatorRepository();
	return {
		deps: {
			tenants,
			roles,
			organizations,
			facilitators,
			clock,
			newTenantId: () => "new-tenant",
			botAddress: "meeting@example.com",
		},
		tenants,
		roles,
		organizations,
		facilitators,
	};
};

describe("TenantCreate with facilitatorTone neutral", () => {
	it("saves default facilitators whose lines and invite emails carry no company-specific text", async () => {
		const made = createDeps();
		expect(
			await TenantCreate(made.deps, {
				slug: "new-co",
				companyName: "New Co",
				facilitatorTone: "neutral",
			}),
		).toEqual({ ok: true, tenantId: "new-tenant" });
		const facilitators = await made.facilitators.listByTenant("new-tenant");
		expect(facilitators).toHaveLength(3);
		for (const facilitator of facilitators) {
			expect(facilitator.inviteEmail).toBe("");
			expect(JSON.stringify(facilitator.lines)).not.toContain("架空商事");
			expect(JSON.stringify(facilitator.lines)).not.toContain("kakuu");
		}
	});

	it("still creates the tenant, the Owner role and the root organization", async () => {
		const made = createDeps();
		await TenantCreate(made.deps, {
			slug: "new-co",
			companyName: "New Co",
			facilitatorTone: "neutral",
		});
		expect(await made.tenants.findBySlug("new-co")).toMatchObject({
			id: "new-tenant",
			companyName: "New Co",
			status: "active",
		});
		expect(await made.roles.listByTenant("new-tenant")).toEqual([
			{
				id: "role-owner-new-tenant",
				tenantId: "new-tenant",
				name: "Owner",
				fixed: "owner",
				permissions: [...PERMISSION_KEYS],
			},
		]);
		expect(await made.organizations.listByTenant("new-tenant")).toEqual([
			{
				id: "organization-root-new-tenant",
				tenantId: "new-tenant",
				name: "New Co",
				parentId: null,
			},
		]);
	});

	it("keeps the SuperAdmin invite email when facilitatorTone is absent", async () => {
		const made = createDeps();
		await TenantCreate(made.deps, { slug: "new-co", companyName: "New Co" });
		expect(
			(await made.facilitators.findById("new-tenant-sales"))?.inviteEmail,
		).toBe("meeting@example.com");
	});

	it("writes 担当者 where the price question is handed over, for a neutral tenant and for any other", async () => {
		for (const facilitatorTone of ["neutral" as const, undefined]) {
			const made = createDeps();
			await TenantCreate(made.deps, {
				slug: "new-co",
				companyName: "New Co",
				facilitatorTone,
			});
			expect(
				(await made.facilitators.findById("new-tenant-sales"))?.facilitation
					.free,
			).toBe("相手の話を遮らない。価格の質問には答えず担当者に渡す");
		}
	});

	it("puts no e-mail address and no vendor reading into a neutral tenant's facilitators", async () => {
		const made = createDeps();
		await TenantCreate(made.deps, {
			slug: "new-co",
			companyName: "New Co",
			facilitatorTone: "neutral",
		});
		for (const facilitator of await made.facilitators.listByTenant(
			"new-tenant",
		)) {
			expect(JSON.stringify(facilitator)).not.toContain("@");
			for (const line of facilitator.lines) expect(line.reading).toBeNull();
		}
	});
});
