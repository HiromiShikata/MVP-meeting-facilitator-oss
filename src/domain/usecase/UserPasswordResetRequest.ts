import type { Clock, UserRepository } from "./adapter-interface/repository";
import type { UserPasswordResetRepository } from "./adapter-interface/repository/UserPasswordResetRepository";
import type { MailSender } from "./adapter-interface/MailSender";

const expiryMilliseconds = 10 * 60 * 1000;

type Dependencies = {
	users: UserRepository;
	passwordResets: UserPasswordResetRepository;
	mailSender: MailSender;
	clock: Clock;
	newResetCode: () => string;
	hashToken: (value: string) => Promise<string>;
};

export async function UserPasswordResetRequest(
	deps: Dependencies,
	input: { email: string },
) {
	const candidates = (await deps.users.findAllByEmail(input.email)).filter(
		(user) => user.status === "active" && user.passwordHash !== null,
	);
	if (candidates.length !== 1) return { ok: true as const };
	const [user] = candidates;
	const code = deps.newResetCode();
	const now = Date.parse(deps.clock.nowIso());
	await deps.passwordResets.save({
		userId: user.id,
		codeHash: await deps.hashToken(`${user.id}:${code}`),
		expiresAtIso: new Date(now + expiryMilliseconds).toISOString(),
		failedAttempts: 0,
		usedAtIso: null,
	});
	await deps.mailSender.send({
		to: input.email,
		subject: "パスワード再設定のコード",
		text: `パスワード再設定のコードは ${code} です。10分以内に入力してください。`,
	});
	return { ok: true as const };
}
