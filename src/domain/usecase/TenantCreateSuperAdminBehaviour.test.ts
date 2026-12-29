import { describe, expect, it } from "vitest";
import { TenantCreate } from "./TenantCreate";
import { PERMISSION_KEYS } from "../entity/Permission";
import type { Tenant } from "../entity/Tenant";
import {
	FixedClock,
	InMemoryMeetingFacilitatorRepository,
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemoryTenantRepository,
} from "./testing/inMemoryRepositories";

const existingTenant: Tenant = {
	id: "existing-tenant",
	slug: "taken-slug",
	companyName: "既存の会社",
	mailDomain: null,
	retentionDays: null,
	status: "active",
};

const clock = new FixedClock("2026-01-01T00:00:00.000Z");

const createDeps = (overrides: {
	tenants?: InMemoryTenantRepository;
	roles?: InMemoryRoleRepository;
	organizations?: InMemoryOrganizationRepository;
	facilitators?: InMemoryMeetingFacilitatorRepository;
	newTenantId?: () => string;
}) => ({
	tenants: overrides.tenants ?? new InMemoryTenantRepository(),
	roles: overrides.roles ?? new InMemoryRoleRepository(),
	clock,
	newTenantId: overrides.newTenantId ?? (() => "new-tenant"),
	organizations: overrides.organizations,
	facilitators: overrides.facilitators,
	botAddress: "meeting@example.com",
});

describe("TenantCreate SuperAdmin behaviour", () => {
	it.each([
		["too short", "A"],
		["leading hyphen", "-abc"],
		["trailing hyphen", "abc-"],
		["underscore", "has_underscore"],
		["uppercase", "Has-Upper"],
		["33 characters", "a".repeat(33)],
	])("returns slugInvalid for %s", async (_label, slug) => {
		const tenants = new InMemoryTenantRepository();
		expect(
			await TenantCreate(createDeps({ tenants }), {
				slug,
				companyName: "新しい会社",
			}),
		).toEqual({ ok: false, reason: "slugInvalid" });
		expect(await tenants.list()).toEqual([]);
	});

	it("accepts a 32 character slug made of letters, digits and hyphens", async () => {
		const slug = `a${"b-".repeat(15)}c`;
		expect(slug).toHaveLength(32);
		expect(
			await TenantCreate(createDeps({}), {
				slug,
				companyName: "新しい会社",
			}),
		).toEqual({ ok: true, tenantId: "new-tenant" });
	});

	it("returns slugDuplicated when the slug is already used and creates nothing", async () => {
		const tenants = new InMemoryTenantRepository([existingTenant]);
		const roles = new InMemoryRoleRepository();
		expect(
			await TenantCreate(createDeps({ tenants, roles }), {
				slug: "taken-slug",
				companyName: "新しい会社",
			}),
		).toEqual({ ok: false, reason: "slugDuplicated" });
		expect(await tenants.list()).toEqual([existingTenant]);
		expect(await roles.listByTenant("new-tenant")).toEqual([]);
	});

	it("returns companyNameEmpty for an empty company name and creates nothing", async () => {
		const tenants = new InMemoryTenantRepository();
		const roles = new InMemoryRoleRepository();
		expect(
			await TenantCreate(createDeps({ tenants, roles }), {
				slug: "new-co",
				companyName: "",
			}),
		).toEqual({ ok: false, reason: "companyNameEmpty" });
		expect(await tenants.list()).toEqual([]);
		expect(await roles.listByTenant("new-tenant")).toEqual([]);
	});

	it("reports slugDuplicated before companyNameEmpty when both apply", async () => {
		const tenants = new InMemoryTenantRepository([existingTenant]);
		expect(
			await TenantCreate(createDeps({ tenants }), {
				slug: "taken-slug",
				companyName: "",
			}),
		).toEqual({ ok: false, reason: "slugDuplicated" });
	});

	it.each([
		[undefined, null],
		["Owner@Example.COM", "example.com"],
	])(
		"saves the tenant as active with mailDomain for ownerEmail %s",
		async (ownerEmail, mailDomain) => {
			const tenants = new InMemoryTenantRepository();
			expect(
				await TenantCreate(createDeps({ tenants }), {
					slug: "new-co",
					companyName: "New Co",
					ownerEmail,
				}),
			).toEqual({ ok: true, tenantId: "new-tenant" });
			expect(await tenants.findBySlug("new-co")).toEqual({
				id: "new-tenant",
				slug: "new-co",
				companyName: "New Co",
				mailDomain,
				retentionDays: null,
				status: "active",
			});
		},
	);

	it("saves the fixed Owner role with every permission", async () => {
		const roles = new InMemoryRoleRepository();
		await TenantCreate(createDeps({ roles }), {
			slug: "new-co",
			companyName: "New Co",
		});
		expect(await roles.listByTenant("new-tenant")).toEqual([
			{
				id: "role-owner-new-tenant",
				tenantId: "new-tenant",
				name: "Owner",
				fixed: "owner",
				permissions: [...PERMISSION_KEYS],
			},
		]);
	});

	it("saves one root organization named after the company", async () => {
		const organizations = new InMemoryOrganizationRepository();
		await TenantCreate(createDeps({ organizations }), {
			slug: "new-co",
			companyName: "New Co",
		});
		expect(await organizations.listByTenant("new-tenant")).toEqual([
			{
				id: "organization-root-new-tenant",
				tenantId: "new-tenant",
				name: "New Co",
				parentId: null,
			},
		]);
	});

	it.each([
		[
			"sales",
			"new-tenant-sales",
			"ファシリテーションボット",
			"商談",
			"meeting@example.com",
			true,
			"こんにちは、架空商事株式会社のファシリテーションボットです。",
		],
		[
			"timekeeper",
			"new-tenant-timekeeper",
			"タイムキーパー",
			"ディスカッションのタイムキーピング",
			"timekeeper@facilitator.example.com",
			false,
			"こんにちは、架空商事株式会社のタイムキーパーです。",
		],
		[
			"brainstorm",
			"new-tenant-brainstorm",
			"ブレストファシリテーター",
			"ブレインストーミング",
			"brainstorm@facilitator.example.com",
			false,
			"こんにちは、架空商事株式会社のブレストファシリテーターです。",
		],
	])(
		"saves the default facilitator %s with its invite email and greeting",
		async (_key, id, name, purpose, inviteEmail, isDefault, greeting) => {
			const facilitators = new InMemoryMeetingFacilitatorRepository();
			await TenantCreate(createDeps({ facilitators }), {
				slug: "example",
				companyName: "架空商事株式会社",
			});
			expect(await facilitators.findById(id)).toMatchObject({
				id,
				tenantId: "new-tenant",
				name,
				purpose,
				inviteEmail,
				isDefault,
				lines: expect.arrayContaining([
					{
						sceneKey: "selfIntroduction",
						text: greeting,
						reading: null,
					},
				]),
			});
		},
	);

	it("refuses to create the tenant when no bot address is configured for non-neutral facilitators", async () => {
		const tenants = new InMemoryTenantRepository();
		const facilitators = new InMemoryMeetingFacilitatorRepository();
		await expect(
			TenantCreate(
				{ ...createDeps({ tenants, facilitators }), botAddress: undefined },
				{ slug: "new-co", companyName: "New Co" },
			),
		).rejects.toThrow("MEETING_BOT_ADDRESS");
		expect(await tenants.findBySlug("new-co")).toBeNull();
		expect(await facilitators.listByTenant("new-tenant")).toEqual([]);
	});

	it("saves exactly three default facilitators with only sales as default", async () => {
		const facilitators = new InMemoryMeetingFacilitatorRepository();
		await TenantCreate(createDeps({ facilitators }), {
			slug: "new-co",
			companyName: "架空商事株式会社",
		});
		const rows = await facilitators.listByTenant("new-tenant");
		expect(rows).toHaveLength(3);
		expect(rows.filter((row) => row.isDefault).map((row) => row.id)).toEqual([
			"new-tenant-sales",
		]);
	});
});
