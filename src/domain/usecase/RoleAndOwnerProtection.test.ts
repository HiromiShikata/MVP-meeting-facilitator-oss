import { describe, expect, it } from "vitest";
import { RoleDelete } from "./RoleDelete";
import { UserStatusUpdate } from "./UserStatusUpdate";
import {
	InMemoryRoleRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
} from "./testing/inMemoryRepositories";

const ownerUser = {
	id: "user-aoyama",
	tenantId: "tenant-kakuu",
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	organizationId: "organization-root",
	status: "active" as const,
	passwordHash: null,
};
const ownerRole = {
	id: "role-owner",
	tenantId: "tenant-kakuu",
	name: "Owner",
	fixed: "owner" as const,
	permissions: [],
};
const managerRole = {
	id: "role-manager",
	tenantId: "tenant-kakuu",
	name: "Manager",
	fixed: null,
	permissions: [],
};
const superAdminRole = {
	id: "role-super-admin",
	tenantId: "tenant-kakuu",
	name: "SuperAdmin",
	fixed: "superAdmin" as const,
	permissions: [],
};

describe("fixed roles and last Owner protection", () => {
	it("requires a fixed-role holder to suspend another fixed-role holder", async () => {
		const result = await UserStatusUpdate(
			{
				users: new InMemoryUserRepository([
					ownerUser,
					{ ...ownerUser, id: "manager" },
				]),
				roles: new InMemoryRoleRepository([ownerRole, managerRole]),
				grants: new InMemoryUserRoleGrantRepository([
					{
						userId: ownerUser.id,
						roleId: ownerRole.id,
						viewableOrganizationIds: [],
						includeChildren: false,
					},
					{
						userId: "manager",
						roleId: managerRole.id,
						viewableOrganizationIds: [],
						includeChildren: false,
					},
				]),
			},
			{
				userId: ownerUser.id,
				status: "suspended",
				actorUserId: "manager",
			} as never,
		);
		expect(result).toEqual({
			ok: false,
			reason: "fixedRoleRequiresFixedActor",
		});
	});
	it("requires a fixed-role holder to suspend a SuperAdmin", async () => {
		await expect(
			UserStatusUpdate(
				{
					users: new InMemoryUserRepository([
						ownerUser,
						{ ...ownerUser, id: "super-admin-user" },
					]),
					roles: new InMemoryRoleRepository([superAdminRole, managerRole]),
					grants: new InMemoryUserRoleGrantRepository([
						{
							userId: "super-admin-user",
							roleId: superAdminRole.id,
							viewableOrganizationIds: [],
							includeChildren: false,
						},
						{
							userId: "manager",
							roleId: managerRole.id,
							viewableOrganizationIds: [],
							includeChildren: false,
						},
					]),
				},
				{
					userId: "super-admin-user",
					status: "suspended",
					actorUserId: "manager",
				} as never,
			),
		).resolves.toEqual({
			ok: false,
			reason: "fixedRoleRequiresFixedActor",
		});
	});
	it("does not delete fixed Owner or SuperAdmin roles", async () => {
		await expect(
			RoleDelete({ roleId: "role-owner", tenantId: "tenant-kakuu" }),
		).resolves.toEqual({ ok: false, reason: "fixedRoleCannotDelete" });
		await expect(
			RoleDelete({
				roleId: "role-super-admin",
				tenantId: "tenant-kakuu",
			}),
		).resolves.toEqual({ ok: false, reason: "fixedRoleCannotDelete" });
	});
	it("does not suspend the last Owner", async () => {
		await expect(
			UserStatusUpdate(
				{
					users: new InMemoryUserRepository([ownerUser]),
					roles: new InMemoryRoleRepository([ownerRole]),
					grants: new InMemoryUserRoleGrantRepository([
						{
							userId: ownerUser.id,
							roleId: ownerRole.id,
							viewableOrganizationIds: [ownerUser.organizationId],
							includeChildren: true,
						},
					]),
				},
				{ userId: ownerUser.id, status: "suspended" },
			),
		).resolves.toEqual({ ok: false, reason: "lastOwner" });
	});
	it("protects a fixed-role holder without relying on the user ID", async () => {
		await expect(
			UserStatusUpdate(
				{
					users: new InMemoryUserRepository([
						{ ...ownerUser, id: "unrelated-user" },
						{ ...ownerUser, id: "second-owner" },
					]),
					roles: new InMemoryRoleRepository([ownerRole, managerRole]),
					grants: new InMemoryUserRoleGrantRepository([
						{
							userId: "unrelated-user",
							roleId: ownerRole.id,
							viewableOrganizationIds: [],
							includeChildren: false,
						},
						{
							userId: "manager",
							roleId: managerRole.id,
							viewableOrganizationIds: [],
							includeChildren: false,
						},
					]),
				},
				{
					userId: "unrelated-user",
					status: "suspended",
					actorUserId: "manager",
				} as never,
			),
		).resolves.toEqual({ ok: false, reason: "fixedRoleRequiresFixedActor" });
	});
	it("does not protect a matching user ID without a fixed-role assignment", async () => {
		await expect(
			UserStatusUpdate(
				{
					users: new InMemoryUserRepository([
						{ ...ownerUser, id: "user-aoyama" },
						{ ...ownerUser, id: "manager" },
					]),
					roles: new InMemoryRoleRepository([ownerRole, managerRole]),
					grants: new InMemoryUserRoleGrantRepository([
						{
							userId: "manager",
							roleId: managerRole.id,
							viewableOrganizationIds: [],
							includeChildren: false,
						},
					]),
				},
				{
					userId: "user-aoyama",
					status: "suspended",
					actorUserId: "manager",
				} as never,
			),
		).resolves.toEqual({ ok: true });
	});
});
