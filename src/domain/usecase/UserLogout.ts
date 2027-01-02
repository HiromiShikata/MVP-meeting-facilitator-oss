import type { SessionRepository } from "./adapter-interface/repository";
import { hashToken as defaultHashToken } from "./tokenHash";
export async function UserLogout(
	deps: {
		sessions: SessionRepository;
		hashToken?: (value: string) => Promise<string>;
	},
	input: { sessionToken: string },
): Promise<void> {
	await deps.sessions.deleteByTokenHash(
		await (deps.hashToken ?? defaultHashToken)(input.sessionToken),
	);
}
