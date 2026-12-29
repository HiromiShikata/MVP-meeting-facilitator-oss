import type { UserEmailVerification } from "../entity/UserEmailVerification";
import type { MailSender } from "./adapter-interface/MailSender";
import type { Clock } from "./adapter-interface/repository";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";

const RESEND_INTERVAL_MS = 60 * 1000;
const CODE_LIFETIME_MS = 10 * 60 * 1000;

export async function UserEmailVerificationCreate(
	deps: {
		verifications: UserEmailVerificationRepository;
		mailSender: MailSender;
		clock: Clock;
		newId: () => string;
		newCode: () => string;
		hashCode: (code: string) => string | Promise<string>;
	},
	input: { email: string },
) {
	const nowIso = deps.clock.nowIso();
	const latest = await deps.verifications.findLatestByEmail(input.email);
	if (
		latest &&
		Date.parse(nowIso) - Date.parse(latest.lastSentAtIso) < RESEND_INTERVAL_MS
	)
		return { ok: false as const, reason: "resendTooSoon" as const };
	const code = deps.newCode();
	const verification: UserEmailVerification = {
		id: deps.newId(),
		email: input.email,
		codeHash: await deps.hashCode(code),
		expiresAtIso: new Date(Date.parse(nowIso) + CODE_LIFETIME_MS).toISOString(),
		lastSentAtIso: nowIso,
		failedAttemptCount: 0,
		usedAtIso: null,
		signedUpAtIso: null,
	};
	await deps.verifications.save(verification);
	await deps.mailSender.send({
		to: input.email,
		subject: "メールアドレスの確認コード",
		text: `確認コードは ${code} です。10分以内に入力してください。`,
	});
	return { ok: true as const };
}
