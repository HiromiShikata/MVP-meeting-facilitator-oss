import { describe, expect, it } from "vitest";
import { TenantCreate } from "./TenantCreate";
import { TenantStop } from "./TenantStop";
import {
	InMemoryRoleRepository,
	InMemoryTenantRepository,
	InMemoryMeetingFacilitatorRepository,
	InMemoryMeetingRepository,
	InMemoryOrganizationRepository,
	InMemoryUserRepository,
	FixedClock,
} from "./testing/inMemoryRepositories";
import { PERMISSION_KEYS } from "../entity/Permission";
import type { Tenant } from "../entity/Tenant";
import { MeetingInvitationReceive } from "./MeetingInvitationReceive";
import { MeetingInvitationStore } from "./MeetingInvitationStore";
import { MeetingVisibilityFilter } from "./MeetingVisibilityFilter";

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
			rootOrganizationId: "root-org",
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

describe("invitation into a tenant created by TenantCreate", () => {
	it("stores the meeting in the tenant's top-level organization, which a grant on that organization lists", async () => {
		const tenants = new InMemoryTenantRepository();
		const roles = new InMemoryRoleRepository();
		const organizations = new InMemoryOrganizationRepository();
		const facilitators = new InMemoryMeetingFacilitatorRepository();
		const meetings = new InMemoryMeetingRepository();
		expect(
			await TenantCreate(
				{
					tenants,
					roles,
					organizations,
					facilitators,
					clock: new FixedClock("2026-01-01T00:00:00.000Z"),
					newTenantId: () => "new-tenant-id",
					botAddress: "meeting@kakuu.example",
				},
				{
					slug: "kakuu-new",
					companyName: "架空商事株式会社",
					ownerEmail: "owner@kakuu-new.example",
					botAddress: "meeting@kakuu.example",
				},
			),
		).toEqual({ ok: true, tenantId: "new-tenant-id" });
		const rootOrganization = (
			await organizations.listByTenant("new-tenant-id")
		).find((organization) => organization.parentId === null);
		expect(rootOrganization).toBeDefined();
		const stored = await new MeetingInvitationStore({
			botAddress: "meeting@kakuu.example",
			tenants,
			meetings,
			facilitators,
			users: new InMemoryUserRepository([]),
			organizations,
		}).run({
			tenantSlug: "kakuu-new",
			calendarEventId: "event-new",
			title: "架空商事株式会社の会議",
			startsAt: "2026-01-01T01:00:00Z",
			endsAt: "2026-01-01T02:00:00Z",
			meetUrl: "https://meet.google.com/abc-wxyz-def",
			organizerEmail: "owner@kakuu-new.example",
			attendees: [
				{ email: "meeting@kakuu.example", displayName: null },
				{ email: "owner@kakuu-new.example", displayName: "Owner" },
				{ email: "guest@client.test", displayName: "Guest" },
			],
			cancelled: false,
		});
		expect(stored.outcome).toBe("stored");
		if (stored.outcome !== "stored") return;
		const visible = MeetingVisibilityFilter({
			userId: "viewer",
			meetings: await meetings.listByTenant("new-tenant-id"),
			roles: [
				{
					id: "role-viewer",
					fixed: null,
					permissions: ["viewMeetingRecords"],
				},
			],
			grants: [
				{
					userId: "viewer",
					roleId: "role-viewer",
					organizations: [
						{
							organizationId: rootOrganization?.id ?? "",
							includeChildren: true,
						},
					],
				},
			],
			organizations: await organizations.listByTenant("new-tenant-id"),
		});
		expect(visible.map((meeting) => meeting.id)).toEqual([stored.meetingId]);
		expect(visible[0]?.organizationId).toBe(rootOrganization?.id);
	});
});
