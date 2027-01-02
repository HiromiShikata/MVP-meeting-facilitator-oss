import { describe, expect, it } from "vitest";
import { InterviewClaim } from "./InterviewClaim";
import {
	FakeInterviewTokenCrypto,
	fakeHashOf,
	FixedInterviewClock,
	InMemoryInterviewRepository,
} from "./testing/inMemoryInterviewRepositories";

const setup = (nowIso: string) => {
	const interviews = new InMemoryInterviewRepository();
	void interviews.save({
		bookingId: "booking-1",
		applicantSlug: "ai-staff-a",
		startsAtIso: "2027-01-19T10:00:00.000Z",
		tokenHash: fakeHashOf("sig-booking-1"),
		status: "scheduled",
		endReason: null,
		deviceClaimHash: null,
		transcriptRefusedAt: null,
		humanInterviewStartsAtIso: null,
	});
	const clock = new FixedInterviewClock(nowIso);
	const useCase = new InterviewClaim({
		interviews,
		tokenCrypto: new FakeInterviewTokenCrypto(),
		clock,
	});
	return { interviews, useCase };
};

describe("InterviewClaim", () => {
	it("binds the interview to the first browser and resumes it for the same browser", async () => {
		const { useCase, interviews } = setup("2027-01-19T10:05:00.000Z");
		const first = await useCase.run({
			token: "sig-booking-1",
			deviceClaimHash: "device-a",
		});
		const again = await useCase.run({
			token: "sig-booking-1",
			deviceClaimHash: "device-a",
		});
		expect(first).toEqual({ ok: true, status: "claimed" });
		expect(again).toEqual({ ok: true, status: "resumed" });
		expect(interviews.rows.get("booking-1")?.deviceClaimHash).toBe("device-a");
		expect(interviews.rows.get("booking-1")?.status).toBe("inProgress");
	});

	it("refuses a second browser while the first one holds the interview", async () => {
		const { useCase, interviews } = setup("2027-01-19T10:05:00.000Z");
		await useCase.run({ token: "sig-booking-1", deviceClaimHash: "device-a" });
		const other = await useCase.run({
			token: "sig-booking-1",
			deviceClaimHash: "device-b",
		});
		expect(other).toEqual({ ok: false, reason: "claimedByAnotherDevice" });
		expect(interviews.rows.get("booking-1")?.deviceClaimHash).toBe("device-a");
	});

	const rejectRows: {
		name: string;
		token: string;
		nowIso: string;
		reason: "notFound" | "notOpen";
	}[] = [
		{
			name: "unknown token",
			token: "sig-unknown",
			nowIso: "2027-01-19T10:05:00.000Z",
			reason: "notFound",
		},
		{
			name: "before the window opens",
			token: "sig-booking-1",
			nowIso: "2027-01-19T09:00:00.000Z",
			reason: "notOpen",
		},
		{
			name: "after the window closes",
			token: "sig-booking-1",
			nowIso: "2027-01-19T10:41:00.000Z",
			reason: "notOpen",
		},
	];
	it.each(rejectRows)("rejects $name", async ({ token, nowIso, reason }) => {
		const { useCase, interviews } = setup(nowIso);
		const result = await useCase.run({ token, deviceClaimHash: "device-a" });
		expect(result).toEqual({ ok: false, reason });
		expect(interviews.rows.get("booking-1")?.deviceClaimHash).toBeNull();
	});
});
