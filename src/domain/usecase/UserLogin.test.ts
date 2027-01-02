import { beforeAll, describe, expect, it } from "vitest";
import { UserLogin } from "./UserLogin";
import {
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
	FixedClock,
} from "./testing/inMemoryRepositories";
import type { User } from "../entity/User";
import type { Tenant } from "../entity/Tenant";
import { hashPassword } from "../entity/UserPassword";

const tenant: Tenant = {
	id: "t1",
	slug: "kakuu",
	companyName: "架空商事株式会社",
	status: "active",
};
const user = (overrides: Partial<User> = {}): User => ({
	id: "u1",
	tenantId: "t1",
	name: "A",
	email: "aoyama.hanako@platform.example",
	organizationId: null,
	status: "active",
	passwordHash: "hash:secret",
	...overrides,
});
const deps = (
	users: User[] = [user()],
	tenants: Tenant[] = [tenant],
	withTestVerifier = true,
) => ({
	users: new InMemoryUserRepository(users),
	sessions: new InMemorySessionRepository(),
	tenants: new InMemoryTenantRepository(tenants),
	clock: new FixedClock("2026-01-01T00:00:00.000Z"),
	newSessionToken: () => "session-token",
	hashToken: async (value: string) => `hash:${value}`,
	...(withTestVerifier
		? {
				verifyPassword: async (value: string, hashed: string) =>
					hashed === `hash:${value}`,
			}
		: {}),
});

describe("UserLogin", () => {
	it.each([
		["unknown email", "not-a-real-user@kakuu.example", "secret"],
		["wrong password", "aoyama.hanako@platform.example", "wrong"],
	])(
		"returns invalidCredentials for %s without enumeration",
		async (_label, email, password) => {
			const result = await UserLogin(
				{ ...deps(), hashToken: async () => "hash:session-token" },
				{ email, password },
			);
			expect(result).toEqual({ ok: false, reason: "invalidCredentials" });
		},
	);
	it("rejects a suspended user after correct password", async () => {
		expect(
			await UserLogin(
				{
					...deps([user({ status: "suspended" })]),
					hashToken: async () => "hash:session-token",
				},
				{
					email: "aoyama.hanako@platform.example",
					password: "secret",
				},
			),
		).toEqual({ ok: false, reason: "userSuspended" });
	});
	it("rejects every login for a stopped tenant", async () => {
		expect(
			await UserLogin(
				{
					...deps([user()], [{ ...tenant, status: "stopped" }]),
					hashToken: async () => "hash:session-token",
				},
				{
					email: "aoyama.hanako@platform.example",
					password: "secret",
				},
			),
		).toEqual({ ok: false, reason: "tenantStopped" });
	});
	it("saves a twelve-hour UTC session on success", async () => {
		const d = deps();
		const result = await UserLogin(
			{ ...d, hashToken: async () => "hash:session-token" },
			{
				email: "aoyama.hanako@platform.example",
				password: "secret",
			},
		);
		expect(result).toEqual({
			ok: true,
			sessionToken: "session-token",
			userId: "u1",
		});
		expect(await d.sessions.findByTokenHash("hash:session-token")).toEqual({
			tokenHash: "hash:session-token",
			userId: "u1",
			tenantId: "t1",
			expiresAtIso: "2026-01-01T12:00:00.000Z",
		});
	});
	it("rejects duplicate matching credentials across tenants", async () => {
		expect(
			await UserLogin(
				{
					...deps([user(), user({ id: "u2", tenantId: "other" })]),
					hashToken: async () => "hash:session-token",
				},
				{
					email: "aoyama.hanako@platform.example",
					password: "secret",
				},
			),
		).toEqual({ ok: false, reason: "invalidCredentials" });
	});
	it("does not authenticate the hash shortcut with the default verifier", async () => {
		const result = await UserLogin(deps([user()], [tenant], false), {
			email: user().email,
			password: "secret",
		});
		expect(result).toEqual({ ok: false, reason: "invalidCredentials" });
	});
	let passwordHash: string;
	beforeAll(async () => {
		passwordHash = await hashPassword("secret");
	});
	it("authenticates a real PBKDF2 password hash with the default verifier", async () => {
		const result = await UserLogin(
			{
				...deps([user({ passwordHash })], [tenant], false),
				hashToken: async () => "hash:session-token",
			},
			{ email: user().email, password: "secret" },
		);
		expect(result).toEqual({
			ok: true,
			sessionToken: "session-token",
			userId: "u1",
		});
	});
});
