import { describe, expect, it } from "vitest";
import type { TenantContractStatus } from "../entity/TenantContract";
import { TenantBotWriteJudge } from "./TenantBotWriteJudge";

const stoppedAtIso = "2026-12-20T00:00:00.000Z";
const before = "2026-12-19T23:59:59.000Z";
const after = "2026-12-20T00:00:01.000Z";

type Stop =
	| "operator"
	| "operatorWithActiveContract"
	| "noContract"
	| TenantContractStatus
	| "paymentFailedWithoutInstant"
	| "endedWithoutInstant";

const inputFor = (stop: Stop) => {
	if (stop === "operator")
		return { tenantStatus: "stopped" as const, contract: null };
	if (stop === "operatorWithActiveContract")
		return {
			tenantStatus: "stopped" as const,
			contract: { status: "active" as const },
		};
	if (stop === "noContract")
		return { tenantStatus: "active" as const, contract: null };
	if (stop === "paymentFailedWithoutInstant")
		return {
			tenantStatus: "active" as const,
			contract: { status: "paymentFailed" as const, stoppedAtIso: null },
		};
	if (stop === "endedWithoutInstant")
		return {
			tenantStatus: "active" as const,
			contract: { status: "ended" as const },
		};
	return {
		tenantStatus: "active" as const,
		contract: { status: stop, stoppedAtIso },
	};
};

const writes = ["recording", "meetingStatus", "result"] as const;
const starts = [before, stoppedAtIso, after, null];

const acceptedWhen = (
	stop: Stop,
	write: (typeof writes)[number],
	startedAtIso: string | null,
) => {
	if (stop === "noContract" || stop === "active" || stop === "cancelScheduled")
		return true;
	if (stop === "paymentFailed" || stop === "ended")
		return write !== "meetingStatus" && startedAtIso === before;
	return false;
};

const stops: Stop[] = [
	"operator",
	"operatorWithActiveContract",
	"noContract",
	"active",
	"cancelScheduled",
	"awaitingPayment",
	"paymentFailed",
	"ended",
	"paymentFailedWithoutInstant",
	"endedWithoutInstant",
];

const cases = stops.flatMap((stop) =>
	writes.flatMap((write) =>
		starts.map((startedAtIso) => ({
			stop,
			write,
			startedAtIso,
			expected: acceptedWhen(stop, write, startedAtIso)
				? "accepted"
				: "refused",
		})),
	),
);

describe("TenantBotWriteJudge", () => {
	it.each(cases)(
		"$stop $write of a meeting started at $startedAtIso is $expected",
		({ stop, write, startedAtIso, expected }) => {
			expect(
				TenantBotWriteJudge({
					...inputFor(stop),
					write,
					meetingStartedAtIso: startedAtIso,
				}),
			).toBe(expected);
		},
	);
});
