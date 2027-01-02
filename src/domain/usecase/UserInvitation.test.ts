import { describe, expect, it } from "vitest";
import { UserInvitationAccept } from "./UserInvitationAccept";
import { UserInvite } from "./UserInvite";
import {
	InMemoryInvitationRepository,
	InMemoryOrganizationRepository,
	InMemoryUserRepository,
	FixedClock,
} from "./testing/inMemoryRepositories";
import type { Invitation } from "../entity/Invitation";
import type { User } from "../entity/User";

const existing: User = {
	id: "u1",
	tenantId: "t1",
	name: "Old",
	email: "aoyama.hanako@platform.example",
	organizationId: null,
	status: "active",
	passwordHash: null,
};
const invitation = (overrides: Partial<Invitation> = {}): Invitation => ({
	tokenHash: "hash:invite",
	tenantId: "t1",
	email: "shiraishi.misaki@kakuu.example",
	roleIds: ["r1"],
	expiresAtIso: "2026-01-02T00:00:00.000Z",
	acceptedAtIso: null,
	...overrides,
});

describe("UserInvite", () => {
	it.each([
		["emailAlreadyRegistered", "aoyama.hanako@platform.example"],
		["invalidEmail", "not-an-email"],
	])("returns %s", async (reason, email) => {
		const users = new InMemoryUserRepository([existing]);
		expect(
			await UserInvite(
				{
					invitations: new InMemoryInvitationRepository(),
					users,
					organizations: new InMemoryOrganizationRepository(),
					clock: new FixedClock("2026-01-01T00:00:00.000Z"),
					newInvitationToken: () => "invite-token",
					hashToken: async (value: string) => `hash:${value}`,
				},
				{
					tenantId: "t1",
					email,
					name: "New",
					organizationId: null,
					roleIds: [],
					expiresInHours: 24,
				},
			),
		).toEqual({ ok: false, reason });
	});
	it("creates an active user and stores only the invitation token hash", async () => {
		const invitations = new InMemoryInvitationRepository();
		const users = new InMemoryUserRepository();
		const result = await UserInvite(
			{
				invitations,
				users,
				organizations: new InMemoryOrganizationRepository(),
				clock: new FixedClock("2026-01-01T00:00:00.000Z"),
				newInvitationToken: () => "invite-token",
				hashToken: async (value: string) => `hash:${value}`,
			},
			{
				tenantId: "t1",
				email: "shiraishi.misaki@kakuu.example",
				name: "New",
				organizationId: null,
				roleIds: ["r1"],
				expiresInHours: 24,
			},
		);
		expect(result).toEqual({ ok: true, invitationToken: "invite-token" });
		expect([...invitations.rows.keys()]).toEqual(["hash:invite-token"]);
		expect((await users.listByTenant("t1"))[0]).toMatchObject({
			email: "shiraishi.misaki@kakuu.example",
			status: "active",
			passwordHash: null,
		});
	});
});

describe("UserInvitationAccept", () => {
	it.each([
		["invitationNotFound", invitation({}), "good-password"],
		[
			"invitationExpired",
			invitation({ expiresAtIso: "2025-12-31T23:59:59.000Z" }),
			"good-password",
		],
		[
			"invitationAlreadyAccepted",
			invitation({ acceptedAtIso: "2026-01-01T01:00:00.000Z" }),
			"good-password",
		],
		["passwordTooShort", invitation(), "short"],
	])("returns %s", async (reason, row, password) => {
		const invitations = new InMemoryInvitationRepository(
			reason === "invitationNotFound" ? [] : [row],
		);
		const result = await UserInvitationAccept(
			{
				invitations,
				users: new InMemoryUserRepository([
					existing,
					{ ...existing, email: "shiraishi.misaki@kakuu.example" },
				]),
				hashToken: async () => "hash:invite",
				clock: new FixedClock("2026-01-01T00:00:00.000Z"),
				hashPassword: async () => "hashed",
			},
			{ invitationToken: "invite", password },
		);
		expect(result).toEqual({ ok: false, reason });
	});
	it("sets the matching user's password and acceptance timestamp, then rejects reuse", async () => {
		const invitations = new InMemoryInvitationRepository([invitation()]);
		const users = new InMemoryUserRepository([
			{ ...existing, email: "shiraishi.misaki@kakuu.example" },
		]);
		const deps = {
			invitations,
			users,
			hashToken: async () => "hash:invite",
			clock: new FixedClock("2026-01-01T00:00:00.000Z"),
			hashPassword: async () => "hashed",
		};
		expect(
			await UserInvitationAccept(deps, {
				invitationToken: "invite",
				password: "long-enough-password",
			}),
		).toEqual({ ok: true, userId: "u1" });
		expect((await users.findById("u1"))?.passwordHash).toBe("hashed");
		expect(
			(await invitations.findByTokenHash("hash:invite"))?.acceptedAtIso,
		).toBe("2026-01-01T00:00:00.000Z");
		expect(
			await UserInvitationAccept(deps, {
				invitationToken: "invite",
				password: "long-enough-password",
			}),
		).toEqual({ ok: false, reason: "invitationAlreadyAccepted" });
	});
	it("rejects accepting an invitation for a user who already has a password", async () => {
		const invitations = new InMemoryInvitationRepository([invitation()]);
		const users = new InMemoryUserRepository([
			{
				...existing,
				email: "shiraishi.misaki@kakuu.example",
				passwordHash: "set",
			},
		]);
		expect(
			await UserInvitationAccept(
				{
					invitations,
					users,
					hashToken: async () => "hash:invite",
					clock: new FixedClock("2026-01-01T00:00:00.000Z"),
				},
				{ invitationToken: "invite", password: "long-enough-password" },
			),
		).toEqual({ ok: false, reason: "userAlreadyHasPassword" });
	});
});
