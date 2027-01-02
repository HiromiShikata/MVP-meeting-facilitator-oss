import { describe, expect, it } from "vitest";
import { UserTwoFactorDisable } from "./UserTwoFactorDisable";
import {
	FixedClock,
	InMemoryUserRepository,
	InMemoryUserTwoFactorAuthenticationRepository,
} from "./testing/inMemoryRepositories";
import { encryptSecret, importSecretKey } from "./secretCipher";
import { base32Encode, totpCode, totpTimeStep } from "./totp";
import type { User } from "../entity/User";

const nowIso = "2026-01-01T00:00:00.000Z";
const secretBytes = new TextEncoder().encode("12345678901234567890");
const base32Secret = base32Encode(secretBytes);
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
	enabled: boolean,
	lastUsedTimeStep: number | null = null,
) => {
	const secretKey = await importSecretKey(new Uint8Array(32).fill(7));
	const twoFactors = new InMemoryUserTwoFactorAuthenticationRepository(
		enabled
			? [
					{
						userId: "u1",
						encryptedSecret: await encryptSecret(secretKey, base32Secret),
						enabled: true,
						lastUsedTimeStep,
						backupCodeHashes: ["hash:backup-a"],
					},
				]
			: [],
	);
	return {
		twoFactors,
		deps: {
			users: new InMemoryUserRepository([user]),
			twoFactors,
			secretKey,
			clock: new FixedClock(nowIso),
			hashToken: async (value: string) => `hash:${value}`,
			verifyPassword: async (value: string, hashed: string) =>
				hashed === `pw:${value}`,
		},
	};
};

describe("UserTwoFactorDisable", () => {
	it("removes the second factor when both the password and a current code are given", async () => {
		const { deps, twoFactors } = await setup(true);
		const code = await totpCode(secretBytes, totpTimeStep(nowIso));
		expect(
			await UserTwoFactorDisable(deps, {
				userId: "u1",
				password: "secret",
				code,
			}),
		).toEqual({ ok: true });
		expect(await twoFactors.findByUserId("u1")).toBeNull();
	});

	it.each([
		["a wrong password with a correct code", "wrong", "code"],
		["a correct password with a wrong code", "secret", "000000"],
	])("keeps the second factor for %s", async (_label, password, codeKind) => {
		const { deps, twoFactors } = await setup(true);
		const code =
			codeKind === "code"
				? await totpCode(secretBytes, totpTimeStep(nowIso))
				: codeKind;
		expect(
			await UserTwoFactorDisable(deps, { userId: "u1", password, code }),
		).toEqual({ ok: false, reason: "invalidCredentials" });
		expect((await twoFactors.findByUserId("u1"))?.enabled).toBe(true);
	});

	it("accepts an unused backup code in place of a current code", async () => {
		const { deps, twoFactors } = await setup(true);
		expect(
			await UserTwoFactorDisable(deps, {
				userId: "u1",
				password: "secret",
				code: "backup-a",
			}),
		).toEqual({ ok: true });
		expect(await twoFactors.findByUserId("u1")).toBeNull();
	});

	it("reports notFound when no second factor is enabled", async () => {
		const { deps } = await setup(false);
		expect(
			await UserTwoFactorDisable(deps, {
				userId: "u1",
				password: "secret",
				code: "000000",
			}),
		).toEqual({ ok: false, reason: "notFound" });
	});
});
