import { describe, expect, it } from "vitest";
import type { User } from "../entity/User";
import type { Tenant } from "../entity/Tenant";
import type { UserLoginChallenge } from "../entity/UserLoginChallenge";
import type { UserTwoFactorAuthentication } from "../entity/UserTwoFactorAuthentication";
import { UserLoginTwoFactorVerify } from "./UserLoginTwoFactorVerify";
import { encryptSecret, importSecretKey } from "./secretCipher";
import {
	FixedClock,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserLoginChallengeRepository,
	InMemoryUserRepository,
	InMemoryUserTwoFactorAuthenticationRepository,
} from "./testing/inMemoryRepositories";
import { base32Encode, totpCode, totpTimeStep } from "./totp";

const nowIso = "2026-01-01T00:00:00.000Z";
const secretBytes = new TextEncoder().encode("12345678901234567890");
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
const challenge: UserLoginChallenge = {
	tokenHash: "hash:challenge-token",
	userId: "u1",
	tenantId: "t1",
	expiresAtIso: "2026-01-01T00:10:00.000Z",
	failedAttempts: 0,
	usedAtIso: null,
};

// Each read yields control before it returns the row it read, as a database round trip does.
class YieldingUserLoginChallengeRepository extends InMemoryUserLoginChallengeRepository {
	override async findByTokenHash(tokenHash: string) {
		const value = await super.findByTokenHash(tokenHash);
		await Promise.resolve();
		return value;
	}
}

const setup = async (factor: Partial<UserTwoFactorAuthentication> = {}) => {
	const secretKey = await importSecretKey(new Uint8Array(32).fill(7));
	const twoFactor: UserTwoFactorAuthentication = {
		userId: "u1",
		encryptedSecret: await encryptSecret(secretKey, base32Encode(secretBytes)),
		enabled: true,
		lastUsedTimeStep: null,
		backupCodeHashes: ["hash:backup-a"],
		...factor,
	};
	const challenges = new YieldingUserLoginChallengeRepository();
	challenges.rows.set(challenge.tokenHash, challenge);
	const hashedCodes: string[] = [];
	return {
		hashedCodes,
		deps: {
			users: new InMemoryUserRepository([user]),
			tenants: new InMemoryTenantRepository([tenant]),
			sessions: new InMemorySessionRepository(),
			challenges,
			twoFactors: new InMemoryUserTwoFactorAuthenticationRepository([
				twoFactor,
			]),
			clock: new FixedClock(nowIso),
			hashToken: async (value: string) => {
				if (/^\d{6}$/.test(value)) hashedCodes.push(value);
				return `hash:${value}`;
			},
			newSessionToken: () => "session-token",
			secretKey,
		},
	};
};

describe("UserLoginTwoFactorVerify under simultaneous requests", () => {
	it("compares at most five codes when twenty wrong codes arrive at once", async () => {
		const { deps, hashedCodes } = await setup();
		const results = await Promise.all(
			Array.from({ length: 20 }, () =>
				UserLoginTwoFactorVerify(deps, {
					challengeToken: "challenge-token",
					code: "000000",
				}),
			),
		);
		expect(hashedCodes.length).toBeLessThanOrEqual(5);
		expect(results.some((result) => result.ok)).toBe(false);
	});
});

describe("UserLoginTwoFactorVerify one-time use under simultaneous requests", () => {
	it("accepts each second-factor code exactly once when identical requests arrive at once", async () => {
		const cases = [
			{
				name: "totp code",
				code: await totpCode(secretBytes, totpTimeStep(nowIso)),
			},
			{ name: "backup code", code: "backup-a" },
		];
		for (const testCase of cases) {
			const { deps } = await setup();
			const results = await Promise.all(
				Array.from({ length: 4 }, () =>
					UserLoginTwoFactorVerify(deps, {
						challengeToken: "challenge-token",
						code: testCase.code,
					}),
				),
			);
			expect(
				results.filter((result) => result.ok),
				testCase.name,
			).toHaveLength(1);
		}
	});
});
