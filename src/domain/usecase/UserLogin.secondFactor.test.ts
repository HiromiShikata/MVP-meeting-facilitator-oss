import { beforeEach, describe, expect, it } from "vitest";
import { UserLogin } from "./UserLogin";
import {
	FixedClock,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
} from "./testing/inMemoryRepositories";
import type { Tenant } from "../entity/Tenant";
import type { User } from "../entity/User";

const tenant: Tenant = {
	id: "t1",
	slug: "kakuu",
	companyName: "架空商事株式会社",
	mailDomain: null,
	retentionDays: null,
	status: "active",
};
const user: User = {
	id: "u1",
	tenantId: "t1",
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	organizationId: null,
	status: "active",
	passwordHash: "hash:secret",
};

const deps = (
	secondFactorChallenge?: (user: User) => Promise<string | null>,
) => {
	const sessions = new InMemorySessionRepository();
	return {
		sessions,
		...{
			users: new InMemoryUserRepository([user]),
			tenants: new InMemoryTenantRepository([tenant]),
			clock: new FixedClock("2026-01-01T00:00:00.000Z"),
			newSessionToken: () => "session-token",
			hashToken: async (value: string) => `hash:${value}`,
			verifyPassword: async (value: string, hashed: string) =>
				hashed === `hash:${value}`,
			...(secondFactorChallenge ? { secondFactorChallenge } : {}),
		},
	};
};

beforeEach(() => {
	new InMemorySessionRepository().rows.clear();
});

describe("UserLogin with a second factor", () => {
	it("returns a challenge and creates no session when the hook returns one", async () => {
		const d = deps(async () => "challenge-token");
		expect(
			await UserLogin(d, { email: user.email, password: "secret" }),
		).toEqual({
			ok: true,
			twoFactorRequired: true,
			challengeToken: "challenge-token",
		});
		expect(d.sessions.rows.size).toBe(0);
	});

	it("creates the session as before when the hook returns no challenge", async () => {
		const d = deps(async () => null);
		expect(
			await UserLogin(d, { email: user.email, password: "secret" }),
		).toEqual({ ok: true, sessionToken: "session-token", userId: "u1" });
		expect(d.sessions.rows.size).toBe(1);
	});

	it("does not ask for a challenge when the password is wrong", async () => {
		let calls = 0;
		const d = deps(async () => {
			calls += 1;
			return "challenge-token";
		});
		expect(
			await UserLogin(d, { email: user.email, password: "wrong" }),
		).toEqual({ ok: false, reason: "invalidCredentials" });
		expect(calls).toBe(0);
	});

	it("does not ask for a challenge for a stopped tenant", async () => {
		let calls = 0;
		const sessions = new InMemorySessionRepository();
		const result = await UserLogin(
			{
				sessions,
				users: new InMemoryUserRepository([user]),
				tenants: new InMemoryTenantRepository([
					{ ...tenant, status: "stopped" },
				]),
				clock: new FixedClock("2026-01-01T00:00:00.000Z"),
				newSessionToken: () => "session-token",
				hashToken: async (value: string) => `hash:${value}`,
				verifyPassword: async (value: string, hashed: string) =>
					hashed === `hash:${value}`,
				secondFactorChallenge: async () => {
					calls += 1;
					return "challenge-token";
				},
			},
			{ email: user.email, password: "secret" },
		);
		expect(result).toEqual({ ok: false, reason: "tenantStopped" });
		expect(calls).toBe(0);
	});
});
