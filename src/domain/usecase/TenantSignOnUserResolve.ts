import type { Tenant } from "../entity/Tenant";
import type {
	Clock,
	SessionRepository,
	UserRepository,
} from "./adapter-interface/repository";
import type { User } from "../entity/User";

export type TenantSignOnUserResolveResult =
	| { ok: true; sessionToken: string; userId: string }
	| {
			ok: false;
			reason: "invitationRequired" | "userSuspended" | "tenantStopped";
	  };

export async function TenantSignOnUserResolve(
	deps: {
		users: UserRepository;
		sessions: SessionRepository;
		clock: Clock;
		newSessionToken: () => string;
		hashToken: (value: string) => Promise<string>;
	},
	input: { tenant: Tenant; verifiedEmail: string },
): Promise<TenantSignOnUserResolveResult> {
	if (input.tenant.status === "stopped")
		return { ok: false, reason: "tenantStopped" };
	const user: User | null = await deps.users.findByTenantAndEmail(
		input.tenant.id,
		input.verifiedEmail,
	);
	if (!user) return { ok: false, reason: "invitationRequired" };
	if (user.status === "suspended")
		return { ok: false, reason: "userSuspended" };

	const sessionToken = deps.newSessionToken();
	const nowMilliseconds = Date.parse(deps.clock.nowIso());
	await deps.sessions.save({
		tokenHash: await deps.hashToken(sessionToken),
		userId: user.id,
		tenantId: input.tenant.id,
		expiresAtIso: new Date(nowMilliseconds + 12 * 60 * 60 * 1000).toISOString(),
	});
	return { ok: true, sessionToken, userId: user.id };
}
