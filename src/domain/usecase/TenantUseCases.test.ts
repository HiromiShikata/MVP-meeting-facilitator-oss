import { describe, expect, it } from "vitest";
import { TenantCreate } from "./TenantCreate";
import { TenantStop } from "./TenantStop";
import {
	InMemoryRoleRepository,
	InMemoryTenantRepository,
	InMemoryMeetingFacilitatorRepository,
	FixedClock,
} from "./testing/inMemoryRepositories";
import { PERMISSION_KEYS } from "../entity/Permission";
import type { Tenant } from "../entity/Tenant";
import { MeetingInvitationReceive } from "./MeetingInvitationReceive";

const tenant: Tenant = {
	id: "t1",
	slug: "kakuu",
	companyName: "架空商事株式会社",
	status: "active",
};

describe("TenantCreate", () => {
	it.each([
		["slugInvalid", "A", "架空商事株式会社"],
		[
			"slugInvalid",
			"too_long_slug_that_exceeds_thirty_two_characters",
			"架空商事株式会社",
		],
		["slugDuplicated", "kakuu", "架空商事株式会社"],
		["companyNameEmpty", "newco", ""],
	])("returns %s", async (reason, slug, companyName) => {
		expect(
			await TenantCreate(
				{
					tenants: new InMemoryTenantRepository([tenant]),
					roles: new InMemoryRoleRepository(),
					clock: new FixedClock("2026-01-01T00:00:00.000Z"),
					newTenantId: () => "new-id",
					botAddress: "meeting@kakuu.example",
				},
				{ slug, companyName },
			),
		).toEqual({ ok: false, reason });
	});
	it("creates a tenant and its fixed owner role with every permission", async () => {
		const tenants = new InMemoryTenantRepository();
		const roles = new InMemoryRoleRepository();
		expect(
			await TenantCreate(
				{
					tenants,
					roles,
					clock: new FixedClock("2026-01-01T00:00:00.000Z"),
					newTenantId: () => "new-id",
					botAddress: "meeting@kakuu.example",
				},
				{ slug: "new-co", companyName: "New Co" },
			),
		).toEqual({ ok: true, tenantId: "new-id" });
		expect(await tenants.findBySlug("new-co")).toMatchObject({
			id: "new-id",
			status: "active",
		});
		expect(await roles.listByTenant("new-id")).toEqual([
			{
				id: expect.any(String),
				tenantId: "new-id",
				name: "Owner",
				fixed: "owner",
				permissions: [...PERMISSION_KEYS],
			},
		]);
	});
	it("creates one default facilitator and assigns it to a new invitation", async () => {
		const tenants = new InMemoryTenantRepository();
		const roles = new InMemoryRoleRepository();
		const facilitators = new InMemoryMeetingFacilitatorRepository();
		await TenantCreate(
			{
				tenants,
				roles,
				facilitators,
				clock: new FixedClock("2026-01-01T00:00:00.000Z"),
				newTenantId: () => "new-id",
				botAddress: "meeting@kakuu.example",
			},
			{
				slug: "kakuu-new",
				companyName: "架空商事株式会社",
				ownerEmail: "aoyama.hanako@kakuu.example",
			},
		);
		const defaults = (await facilitators.listByTenant("new-id")).filter(
			(facilitator) => facilitator.isDefault,
		);
		expect(defaults).toHaveLength(1);
		expect(defaults[0]?.inviteEmail).toBe("meeting@kakuu.example");
		expect(defaults[0]?.facilitation.free).toContain("担当者に渡す");
		expect(defaults[0]?.facilitation.free).not.toContain("青山");
		const invitation = await MeetingInvitationReceive({
			tenantSlug: "kakuu-new",
			calendarEventId: "event-new",
			title: "架空商事株式会社の会議",
			startsAt: "2026-01-01T01:00:00Z",
			endsAt: "2026-01-01T02:00:00Z",
			meetUrl: "https://meet.google.com/abc-wxyz-def",
			organizerEmail: "aoyama.hanako@kakuu.example",
			attendees: [
				{
					email: "meeting@kakuu.example",
					displayName: "Facilitator",
				},
			],
			cancelled: false,
			existingMeeting: null,
			tenant: {
				id: "new-id",
				mailDomain: "kakuu.example",
			},
			users: [],
			defaultFacilitatorId: defaults[0]?.id ?? null,
			botAddress: "meeting@kakuu.example",
		});
		expect(invitation.meeting.facilitatorId).toBe(defaults[0]?.id);
	});
});

describe("TenantStop", () => {
	it("stops the requested tenant and is tenant-isolated", async () => {
		const tenants = new InMemoryTenantRepository([
			tenant,
			{ ...tenant, id: "other", slug: "other" },
		]);
		expect(
			await TenantStop(
				{ tenants, clock: new FixedClock("2026-01-01T00:00:00.000Z") },
				{ tenantId: "missing" },
			),
		).toEqual({
			ok: false,
			reason: "tenantNotFound",
		});
		expect(
			await TenantStop(
				{ tenants, clock: new FixedClock("2026-01-01T00:00:00.000Z") },
				{ tenantId: "t1" },
			),
		).toEqual({
			ok: true,
		});
		expect((await tenants.findBySlug("kakuu"))?.status).toBe("stopped");
		expect((await tenants.findBySlug("other"))?.status).toBe("active");
	});
});
