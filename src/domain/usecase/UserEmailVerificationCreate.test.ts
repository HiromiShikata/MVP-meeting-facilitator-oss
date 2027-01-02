import { describe, expect, it } from "vitest";
import { UserEmailVerificationCreate } from "./UserEmailVerificationCreate";
import type { UserEmailVerification } from "../entity/UserEmailVerification";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";
import type { MailSender } from "./adapter-interface/MailSender";

class InMemoryUserEmailVerificationRepository
	implements UserEmailVerificationRepository
{
	readonly rows = new Map<string, UserEmailVerification>();
	constructor(rows: UserEmailVerification[] = []) {
		for (const row of rows) this.rows.set(row.id, row);
	}
	async findLatestByEmail(email: string) {
		const matches = [...this.rows.values()]
			.filter((row) => row.email === email)
			.sort((a, b) => b.lastSentAtIso.localeCompare(a.lastSentAtIso));
		return matches[0] ?? null;
	}
	async save(verification: UserEmailVerification) {
		this.rows.set(verification.id, verification);
	}
}

class RecordingMailSender implements MailSender {
	readonly sent: { to: string; subject: string; text: string }[] = [];
	async send(message: { to: string; subject: string; text: string }) {
		this.sent.push(message);
	}
}

const clockAt = (nowIso: string) => ({ nowIso: () => nowIso });

const addSeconds = (iso: string, seconds: number) =>
	new Date(Date.parse(iso) + seconds * 1000).toISOString();

const firstSentAtIso = "2026-01-01T00:00:00.000Z";

const createDeps = (
	verifications: InMemoryUserEmailVerificationRepository,
	mailSender: RecordingMailSender,
	nowIso: string,
) => ({
	verifications,
	mailSender,
	clock: clockAt(nowIso),
	newId: () => "verification-1",
	newCode: () => "012345",
	hashCode: (code: string) => `digest-of-${code.length}-digits`,
});

describe("UserEmailVerificationCreate", () => {
	it("sends a six digit code by mail and stores only its hash with a ten minute expiry", async () => {
		const verifications = new InMemoryUserEmailVerificationRepository();
		const mailSender = new RecordingMailSender();
		expect(
			await UserEmailVerificationCreate(
				createDeps(verifications, mailSender, firstSentAtIso),
				{ email: "owner@example.com" },
			),
		).toEqual({ ok: true });
		expect(mailSender.sent).toHaveLength(1);
		expect(mailSender.sent[0]?.to).toBe("owner@example.com");
		expect(mailSender.sent[0]?.text).toContain("012345");
		const stored = await verifications.findLatestByEmail("owner@example.com");
		expect(stored).toEqual({
			id: "verification-1",
			email: "owner@example.com",
			codeHash: "digest-of-6-digits",
			expiresAtIso: "2026-01-01T00:10:00.000Z",
			lastSentAtIso: firstSentAtIso,
			failedAttemptCount: 0,
			usedAtIso: null,
			signedUpAtIso: null,
		});
		expect(JSON.stringify(stored)).not.toContain("012345");
	});

	it.each([
		[
			"59 seconds after the last send",
			59,
			{ ok: false, reason: "resendTooSoon" },
			1,
		],
		["60 seconds after the last send", 60, { ok: true }, 2],
		["61 seconds after the last send", 61, { ok: true }, 2],
	])(
		"handles a resend %s",
		async (_label, elapsedSeconds, expected, expectedMailCount) => {
			const verifications = new InMemoryUserEmailVerificationRepository();
			const mailSender = new RecordingMailSender();
			await UserEmailVerificationCreate(
				createDeps(verifications, mailSender, firstSentAtIso),
				{ email: "owner@example.com" },
			);
			expect(
				await UserEmailVerificationCreate(
					createDeps(
						verifications,
						mailSender,
						addSeconds(firstSentAtIso, elapsedSeconds),
					),
					{ email: "owner@example.com" },
				),
			).toEqual(expected);
			expect(mailSender.sent).toHaveLength(expectedMailCount);
		},
	);

	it("stores nothing new and sends no mail when a resend is refused", async () => {
		const verifications = new InMemoryUserEmailVerificationRepository();
		const mailSender = new RecordingMailSender();
		await UserEmailVerificationCreate(
			createDeps(verifications, mailSender, firstSentAtIso),
			{ email: "owner@example.com" },
		);
		const before = JSON.stringify([...verifications.rows.values()]);
		await UserEmailVerificationCreate(
			{
				...createDeps(
					verifications,
					mailSender,
					addSeconds(firstSentAtIso, 10),
				),
				newId: () => "verification-2",
			},
			{ email: "owner@example.com" },
		);
		expect(JSON.stringify([...verifications.rows.values()])).toBe(before);
		expect(mailSender.sent).toHaveLength(1);
	});
});
