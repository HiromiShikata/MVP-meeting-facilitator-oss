import { describe, expect, it } from "vitest";
import type { UserEmailVerification } from "../entity/UserEmailVerification";
import { UserEmailVerificationPurge } from "./UserEmailVerificationPurge";
import {
	FixedClock,
	InMemoryUserEmailVerificationRepository,
} from "./testDoubles";

const NOW_ISO = "2027-03-28T12:00:00.000Z";
const MINUTE_MS = 60000;
const isoMinutesFromNow = (minutes: number) =>
	new Date(Date.parse(NOW_ISO) + minutes * MINUTE_MS).toISOString();

const verificationRow = (
	id: string,
	expiresAtIso: string,
	signedUpAtIso: string | null,
): UserEmailVerification => ({
	id,
	email: `${id}@example.test`,
	codeHash: "code-hash",
	expiresAtIso,
	lastSentAtIso: isoMinutesFromNow(-10),
	failedAttemptCount: 0,
	usedAtIso: null,
	signedUpAtIso,
});

describe("UserEmailVerificationPurge", () => {
	it("deletes a row that did not lead to a sign-up only once 24 hours have passed since its code expired", async () => {
		const cases: Array<{
			id: string;
			expiresAtIso: string;
			deleted: boolean;
		}> = [
			{
				id: "expired-25h-ago",
				expiresAtIso: isoMinutesFromNow(-25 * 60),
				deleted: true,
			},
			{
				id: "expired-exactly-24h-ago",
				expiresAtIso: isoMinutesFromNow(-24 * 60),
				deleted: true,
			},
			{
				id: "expired-23h59m-ago",
				expiresAtIso: isoMinutesFromNow(-(24 * 60 - 1)),
				deleted: false,
			},
			{
				id: "expired-just-now",
				expiresAtIso: NOW_ISO,
				deleted: false,
			},
			{
				id: "expires-in-10m",
				expiresAtIso: isoMinutesFromNow(10),
				deleted: false,
			},
			{
				id: "expires-in-1d",
				expiresAtIso: isoMinutesFromNow(24 * 60),
				deleted: false,
			},
		];
		const verifications = new InMemoryUserEmailVerificationRepository(
			cases.map((item) => verificationRow(item.id, item.expiresAtIso, null)),
		);
		expect(verifications.rows).toHaveLength(cases.length);

		await UserEmailVerificationPurge({
			verifications,
			clock: new FixedClock(NOW_ISO),
		});

		expect(verifications.rows.map((row) => row.id)).toEqual(
			cases.filter((item) => !item.deleted).map((item) => item.id),
		);
	});

	it("keeps every row that led to a sign-up, however long ago its code expired, and deletes the unsigned expired row beside it", async () => {
		const verifications = new InMemoryUserEmailVerificationRepository([
			verificationRow(
				"signed-up-400d-ago",
				isoMinutesFromNow(-400 * 24 * 60),
				isoMinutesFromNow(-400 * 24 * 60 + 10),
			),
			verificationRow(
				"signed-up-expired-25h-ago",
				isoMinutesFromNow(-25 * 60),
				isoMinutesFromNow(-25 * 60 - 5),
			),
			verificationRow(
				"unsigned-expired-48h-ago",
				isoMinutesFromNow(-48 * 60),
				null,
			),
		]);

		await UserEmailVerificationPurge({
			verifications,
			clock: new FixedClock(NOW_ISO),
		});

		expect(verifications.rows.map((row) => row.id)).toEqual([
			"signed-up-400d-ago",
			"signed-up-expired-25h-ago",
		]);
	});
});
