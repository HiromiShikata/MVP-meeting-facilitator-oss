import { beforeEach, describe, expect, it } from "vitest";
import { UserGoogleLogin } from "./UserGoogleLogin";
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
	passwordHash: null,
};

const deps = (
	secondFactorChallenge?: (user: User) => Promise<string | null>,
) => {
	const sessions = new InMemorySessionRepository();
	return {
		sessions,
		users: new InMemoryUserRepository([user]),
		tenants: new InMemoryTenantRepository([tenant]),
		clock: new FixedClock("2026-01-01T00:00:00.000Z"),
		newSessionToken: () => "session-token",
		hashToken: async (value: string) => `hash:${value}`,
		...(secondFactorChallenge ? { secondFactorChallenge } : {}),
	};
};

beforeEach(() => {
	new InMemorySessionRepository().rows.clear();
});

describe("UserGoogleLogin with a second factor", () => {
	it("returns a challenge and creates no session when the hook returns one", async () => {
		const d = deps(async () => "challenge-token");
		expect(await UserGoogleLogin(d, "u1")).toEqual({
			ok: true,
			twoFactorRequired: true,
			challengeToken: "challenge-token",
		});
		expect(d.sessions.rows.size).toBe(0);
	});

	it("keeps the session result when no challenge is required", async () => {
		const d = deps(async () => null);
		expect(await UserGoogleLogin(d, "u1")).toEqual({
			ok: true,
			sessionToken: "session-token",
			tenantSlug: "kakuu",
		});
	});
});
