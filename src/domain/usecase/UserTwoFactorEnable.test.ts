import { describe, expect, it } from "vitest";
import { UserTwoFactorSetup } from "./UserTwoFactorSetup";
import { UserTwoFactorEnable } from "./UserTwoFactorEnable";
import {
	FixedClock,
	InMemoryUserTwoFactorAuthenticationRepository,
} from "./testing/inMemoryRepositories";
import { importSecretKey } from "./secretCipher";
import { base32Encode, totpCode, totpTimeStep } from "./totp";
import type { UserTwoFactorAuthentication } from "../entity/UserTwoFactorAuthentication";

const secretBytes = new TextEncoder().encode("12345678901234567890");
const nowIso = "2026-01-01T00:00:00.000Z";
const nowStep = totpTimeStep(nowIso);

const setupDeps = async (
	rows: UserTwoFactorAuthentication[] = [],
	currentIso = nowIso,
) => {
	const twoFactors = new InMemoryUserTwoFactorAuthenticationRepository(rows);
	const secretKey = await importSecretKey(new Uint8Array(32).fill(7));
	const common = {
		twoFactors,
		secretKey,
		clock: new FixedClock(currentIso),
		hashToken: async (value: string) => `hash:${value}`,
	};
	return {
		twoFactors,
		setup: {
			...common,
			newTotpSecret: () => secretBytes,
		},
		enable: {
			...common,
			newBackupCode: (() => {
				let index = 0;
				return () => {
					index += 1;
					return `backup${index}`;
				};
			})(),
		},
	};
};

describe("UserTwoFactorSetup", () => {
	it("stores a pending secret encrypted and returns an otpauth URI carrying it", async () => {
		const { twoFactors, setup } = await setupDeps();
		const result = await UserTwoFactorSetup(setup, {
			userId: "u1",
			issuer: "Facilitator MVP",
			accountName: "aoyama.hanako@platform.example",
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const uri = new URL(result.otpAuthUri);
		expect(uri.searchParams.get("secret")).toBe(base32Encode(secretBytes));
		const stored = await twoFactors.findByUserId("u1");
		expect(stored?.enabled).toBe(false);
		expect(stored?.encryptedSecret).not.toContain(base32Encode(secretBytes));
	});

	it("refuses to replace the secret of an enabled second factor", async () => {
		const { setup } = await setupDeps([
			{
				userId: "u1",
				encryptedSecret: "x",
				enabled: true,
				lastUsedTimeStep: 1,
				backupCodeHashes: [],
			},
		]);
		expect(
			await UserTwoFactorSetup(setup, {
				userId: "u1",
				issuer: "Facilitator MVP",
				accountName: "aoyama.hanako@platform.example",
			}),
		).toEqual({ ok: false, reason: "conflict" });
	});
});

describe("UserTwoFactorEnable", () => {
	it("is not completed by a wrong code and keeps the pending state", async () => {
		const { setup, enable, twoFactors } = await setupDeps();
		await UserTwoFactorSetup(setup, {
			userId: "u1",
			issuer: "Facilitator MVP",
			accountName: "aoyama.hanako@platform.example",
		});
		expect(
			await UserTwoFactorEnable(enable, { userId: "u1", code: "000000" }),
		).toEqual({ ok: false, reason: "invalidCode" });
		expect((await twoFactors.findByUserId("u1"))?.enabled).toBe(false);
	});

	it("enables with a correct code, issues ten single use backup codes and records the used step", async () => {
		const { setup, enable, twoFactors } = await setupDeps();
		await UserTwoFactorSetup(setup, {
			userId: "u1",
			issuer: "Facilitator MVP",
			accountName: "aoyama.hanako@platform.example",
		});
		const code = await totpCode(secretBytes, nowStep);
		const result = await UserTwoFactorEnable(enable, { userId: "u1", code });
		expect(result).toEqual({
			ok: true,
			backupCodes: [
				"backup1",
				"backup2",
				"backup3",
				"backup4",
				"backup5",
				"backup6",
				"backup7",
				"backup8",
				"backup9",
				"backup10",
			],
		});
		const stored = await twoFactors.findByUserId("u1");
		expect(stored?.enabled).toBe(true);
		expect(stored?.lastUsedTimeStep).toBe(nowStep);
		expect(stored?.backupCodeHashes).toEqual(
			Array.from({ length: 10 }, (_v, index) => `hash:backup${index + 1}`),
		);
	});

	it("refuses when no pending setup exists", async () => {
		const { enable } = await setupDeps();
		expect(
			await UserTwoFactorEnable(enable, { userId: "u1", code: "000000" }),
		).toEqual({ ok: false, reason: "notFound" });
	});

	it("refuses when the second factor is already enabled", async () => {
		const { enable } = await setupDeps([
			{
				userId: "u1",
				encryptedSecret: "x",
				enabled: true,
				lastUsedTimeStep: null,
				backupCodeHashes: [],
			},
		]);
		expect(
			await UserTwoFactorEnable(enable, { userId: "u1", code: "000000" }),
		).toEqual({ ok: false, reason: "conflict" });
	});
});
