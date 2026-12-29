import { beforeEach, describe, expect, it } from "vitest";
import { UserLoginChallengeCreate } from "./UserLoginChallengeCreate";
import { UserLoginTwoFactorVerify } from "./UserLoginTwoFactorVerify";
import {
	FixedClock,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserLoginChallengeRepository,
	InMemoryUserRepository,
	InMemoryUserTwoFactorAuthenticationRepository,
} from "./testing/inMemoryRepositories";
import { encryptSecret, importSecretKey } from "./secretCipher";
import { base32Encode, totpCode, totpTimeStep } from "./totp";
import type { Tenant } from "../entity/Tenant";
import type { User } from "../entity/User";
import type { UserTwoFactorAuthentication } from "../entity/UserTwoFactorAuthentication";

const secretBytes = new TextEncoder().encode("12345678901234567890");
const base32Secret = base32Encode(secretBytes);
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
	passwordHash: "pw:secret",
};

const setup = async (
	options: {
		nowIso?: string;
		users?: User[];
		tenants?: Tenant[];
		factor?: Partial<UserTwoFactorAuthentication>;
	} = {},
) => {
	const secretKey = await importSecretKey(new Uint8Array(32).fill(7));
	const twoFactor: UserTwoFactorAuthentication = {
		userId: "u1",
		encryptedSecret: await encryptSecret(secretKey, base32Secret),
		enabled: true,
		lastUsedTimeStep: null,
		backupCodeHashes: ["hash:backup-a"],
		...options.factor,
	};
	const twoFactors = new InMemoryUserTwoFactorAuthenticationRepository([
		twoFactor,
	]);
	const challenges = new InMemoryUserLoginChallengeRepository();
	const sessions = new InMemorySessionRepository();
	const clock = new FixedClock(options.nowIso ?? "2026-01-01T00:00:00.000Z");
	const common = {
		twoFactors,
		challenges,
		clock,
		hashToken: async (value: string) => `hash:${value}`,
	};
	const verifyDeps = {
		...common,
		users: new InMemoryUserRepository(options.users ?? [user]),
		tenants: new InMemoryTenantRepository(options.tenants ?? [tenant]),
		sessions,
		newSessionToken: () => "session-token",
		secretKey,
	};
	return {
		twoFactors,
		challenges,
		sessions,
		createDeps: { ...common, newLoginChallengeToken: () => "challenge-token" },
		verifyDeps,
	};
};

beforeEach(() => {
	new InMemorySessionRepository().rows.clear();
});

describe("UserLoginChallengeCreate", () => {
	it("returns no challenge when the second factor is not enabled", async () => {
		const { createDeps, challenges } = await setup({
			factor: { enabled: false },
		});
		expect(await UserLoginChallengeCreate(createDeps, "u1", "t1")).toBeNull();
		expect(challenges.rows.size).toBe(0);
	});

	it("stores only the hash of a five minute challenge", async () => {
		const { createDeps, challenges } = await setup();
		expect(await UserLoginChallengeCreate(createDeps, "u1", "t1")).toBe(
			"challenge-token",
		);
		expect(challenges.rows.get("hash:challenge-token")).toEqual({
			tokenHash: "hash:challenge-token",
			userId: "u1",
			tenantId: "t1",
			expiresAtIso: "2026-01-01T00:05:00.000Z",
			failedAttempts: 0,
			usedAtIso: null,
		});
	});
});

describe("UserLoginTwoFactorVerify", () => {
	it("creates a twelve hour session with a current code and marks the challenge used", async () => {
		const { createDeps, verifyDeps, sessions, challenges, twoFactors } =
			await setup();
		await UserLoginChallengeCreate(createDeps, "u1", "t1");
		const code = await totpCode(
			secretBytes,
			totpTimeStep("2026-01-01T00:00:00.000Z"),
		);
		expect(
			await UserLoginTwoFactorVerify(verifyDeps, {
				challengeToken: "challenge-token",
				code,
			}),
		).toEqual({ ok: true, sessionToken: "session-token", userId: "u1" });
		expect(sessions.rows.get("hash:session-token")).toEqual({
			tokenHash: "hash:session-token",
			userId: "u1",
			tenantId: "t1",
			expiresAtIso: "2026-01-01T12:00:00.000Z",
		});
		expect(challenges.rows.get("hash:challenge-token")?.usedAtIso).toBe(
			"2026-01-01T00:00:00.000Z",
		);
		expect((await twoFactors.findByUserId("u1"))?.lastUsedTimeStep).toBe(
			totpTimeStep("2026-01-01T00:00:00.000Z"),
		);
	});

	it("rejects a replay of the same code in another challenge", async () => {
		const { createDeps, verifyDeps } = await setup();
		await UserLoginChallengeCreate(createDeps, "u1", "t1");
		const code = await totpCode(
			secretBytes,
			totpTimeStep("2026-01-01T00:00:00.000Z"),
		);
		await UserLoginTwoFactorVerify(verifyDeps, {
			challengeToken: "challenge-token",
			code,
		});
		await UserLoginChallengeCreate(
			{ ...createDeps, newLoginChallengeToken: () => "second-token" },
			"u1",
			"t1",
		);
		expect(
			await UserLoginTwoFactorVerify(verifyDeps, {
				challengeToken: "second-token",
				code,
			}),
		).toEqual({ ok: false, reason: "invalidCredentials" });
	});

	it("consumes a backup code so it cannot be used again", async () => {
		const { createDeps, verifyDeps, twoFactors } = await setup();
		await UserLoginChallengeCreate(createDeps, "u1", "t1");
		expect(
			await UserLoginTwoFactorVerify(verifyDeps, {
				challengeToken: "challenge-token",
				code: "backup-a",
			}),
		).toEqual({ ok: true, sessionToken: "session-token", userId: "u1" });
		expect((await twoFactors.findByUserId("u1"))?.backupCodeHashes).toEqual([]);
		await UserLoginChallengeCreate(
			{ ...createDeps, newLoginChallengeToken: () => "second-token" },
			"u1",
			"t1",
		);
		expect(
			await UserLoginTwoFactorVerify(verifyDeps, {
				challengeToken: "second-token",
				code: "backup-a",
			}),
		).toEqual({ ok: false, reason: "invalidCredentials" });
	});

	it("invalidates the challenge after five wrong codes, even for the correct code", async () => {
		const { createDeps, verifyDeps, challenges } = await setup();
		await UserLoginChallengeCreate(createDeps, "u1", "t1");
		for (let attempt = 1; attempt <= 5; attempt += 1)
			await UserLoginTwoFactorVerify(verifyDeps, {
				challengeToken: "challenge-token",
				code: "000000",
			});
		expect(challenges.rows.get("hash:challenge-token")?.failedAttempts).toBe(5);
		const code = await totpCode(
			secretBytes,
			totpTimeStep("2026-01-01T00:00:00.000Z"),
		);
		expect(
			await UserLoginTwoFactorVerify(verifyDeps, {
				challengeToken: "challenge-token",
				code,
			}),
		).toEqual({ ok: false, reason: "invalidCredentials" });
	});

	it("rejects a challenge at its five minute expiry", async () => {
		const { createDeps, verifyDeps } = await setup();
		await UserLoginChallengeCreate(createDeps, "u1", "t1");
		const expiredDeps = {
			...verifyDeps,
			clock: new FixedClock("2026-01-01T00:05:00.000Z"),
		};
		const code = await totpCode(
			secretBytes,
			totpTimeStep("2026-01-01T00:05:00.000Z"),
		);
		expect(
			await UserLoginTwoFactorVerify(expiredDeps, {
				challengeToken: "challenge-token",
				code,
			}),
		).toEqual({ ok: false, reason: "invalidCredentials" });
	});

	it.each([
		[
			"a suspended user",
			{ users: [{ ...user, status: "suspended" as const }] },
			"userSuspended",
		],
		[
			"a stopped tenant",
			{ tenants: [{ ...tenant, status: "stopped" as const }] },
			"tenantStopped",
		],
	])("rejects %s after a correct code", async (_label, overrides, reason) => {
		const { createDeps, verifyDeps, sessions } = await setup(overrides);
		await UserLoginChallengeCreate(createDeps, "u1", "t1");
		const code = await totpCode(
			secretBytes,
			totpTimeStep("2026-01-01T00:00:00.000Z"),
		);
		expect(
			await UserLoginTwoFactorVerify(verifyDeps, {
				challengeToken: "challenge-token",
				code,
			}),
		).toEqual({ ok: false, reason });
		expect(sessions.rows.size).toBe(0);
	});

	it("rejects an unknown challenge token", async () => {
		const { verifyDeps } = await setup();
		expect(
			await UserLoginTwoFactorVerify(verifyDeps, {
				challengeToken: "unknown",
				code: "000000",
			}),
		).toEqual({ ok: false, reason: "invalidCredentials" });
	});
});
