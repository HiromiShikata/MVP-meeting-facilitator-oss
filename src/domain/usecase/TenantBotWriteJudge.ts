import type { Tenant } from "../entity/Tenant";
import type { TenantContract } from "../entity/TenantContract";

export type TenantBotWriteJudgement = "accepted" | "refused";

export function TenantBotWriteJudge(input: {
	tenantStatus: Tenant["status"];
	contract: Pick<TenantContract, "status" | "stoppedAtIso"> | null;
	meetingStartedAtIso: string | null;
}): TenantBotWriteJudgement {
	if (input.tenantStatus === "stopped") return "refused";
	const contract = input.contract;
	if (contract === null) return "accepted";
	switch (contract.status) {
		case "active":
		case "cancelScheduled":
			return "accepted";
		case "awaitingPayment":
			return "refused";
		case "paymentFailed":
		case "ended": {
			const stoppedAtIso = contract.stoppedAtIso ?? null;
			return input.meetingStartedAtIso !== null &&
				stoppedAtIso !== null &&
				input.meetingStartedAtIso < stoppedAtIso
				? "accepted"
				: "refused";
		}
	}
}
