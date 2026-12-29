import { describe, expect, it } from "vitest";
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
import { base32Encode } from "./totp";
import { encryptSecret, importSecretKey } from "./secretCipher";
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
	name: "利用者",
	email: "user@example.test",
	organizationId: null,
	status: "active",
	passwordHash: "pw:secret",
};

const setup = async () => {
	const secretKey = await importSecretKey(new Uint8Array(32).fill(7));
	const twoFactor: UserTwoFactorAuthentication = {
		userId: "u1",
		encryptedSecret: await encryptSecret(secretKey, base32Secret),
		enabled: true,
		lastUsedTimeStep: null,
		backupCodeHashes: ["hash:backup-a"],
	};
	const common = {
		twoFactors: new InMemoryUserTwoFactorAuthenticationRepository([twoFactor]),
		challenges: new InMemoryUserLoginChallengeRepository(),
		clock: new FixedClock("2026-01-01T00:00:00.000Z"),
		hashToken: async (value: string) => `hash:${value}`,
	};
	const createDeps = {
		...common,
		newLoginChallengeToken: () => "challenge-token",
	};
	await UserLoginChallengeCreate(createDeps, "u1", "t1");
	return {
		verifyDeps: {
			...common,
			users: new InMemoryUserRepository([user]),
			tenants: new InMemoryTenantRepository([tenant]),
			sessions: new InMemorySessionRepository(),
			newSessionToken: () => "session-token",
			secretKey,
		},
	};
};

describe("UserLoginTwoFactorVerify reports a backup code use", () => {
	it.each([
		{
			label: "a backup code signs in and is reported",
			code: "backup-a",
			reported: 1,
		},
		{
			label: "a wrong code is refused and not reported",
			code: "000000",
			reported: 0,
		},
	])("$label", async ({ code, reported }) => {
		const { verifyDeps } = await setup();
		const used: string[] = [];
		const result = await UserLoginTwoFactorVerify(
			{
				...verifyDeps,
				onBackupCodeUsed: async (signedIn) => {
					used.push(signedIn.id);
				},
			},
			{ challengeToken: "challenge-token", code },
		);
		expect(used).toHaveLength(reported);
		expect(result.ok).toBe(reported === 1);
	});
});
