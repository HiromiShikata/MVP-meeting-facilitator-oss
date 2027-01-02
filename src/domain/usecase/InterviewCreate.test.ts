import { describe, expect, it } from "vitest";
import { InterviewCreate } from "./InterviewCreate";
import {
	FakeInterviewTokenCrypto,
	fakeHashOf,
	FixedInterviewClock,
	InMemoryInterviewApplicantRepository,
	InMemoryInterviewRepository,
} from "./testing/inMemoryInterviewRepositories";

const setup = (nowIso: string) => {
	const interviews = new InMemoryInterviewRepository();
	const applicants = new InMemoryInterviewApplicantRepository();
	const clock = new FixedInterviewClock(nowIso);
	void applicants.save({
		slug: "ai-staff-a",
		name: "Fictional Staff A",
		role: "Bookkeeping",
		photoKey: null,
		voice: "voice-a",
		instructions: "Greet the visitor.",
		facts: "No fixed facts.",
	});
	const useCase = new InterviewCreate({
		interviews,
		applicants,
		tokenCrypto: new FakeInterviewTokenCrypto(),
		clock,
	});
	return { interviews, useCase, clock };
};

describe("InterviewCreate", () => {
	it("returns the same token for the same booking id on every call", async () => {
		const { useCase } = setup("2027-01-10T00:00:00.000Z");
		const input = {
			bookingId: "booking-1",
			applicantSlug: "ai-staff-a",
			startsAtIso: "2027-01-19T10:00:00.000Z",
		};
		const first = await useCase.run(input);
		const second = await useCase.run(input);
		expect(first).toEqual({ ok: true, token: "sig-booking-1" });
		expect(second).toEqual(first);
	});

	it("stores only the hash of the token, never the plain token", async () => {
		const { useCase, interviews } = setup("2027-01-10T00:00:00.000Z");
		await useCase.run({
			bookingId: "booking-1",
			applicantSlug: "ai-staff-a",
			startsAtIso: "2027-01-19T10:00:00.000Z",
		});
		const stored = interviews.rows.get("booking-1");
		expect(stored?.tokenHash).toBe(fakeHashOf("sig-booking-1"));
		expect(JSON.stringify(stored)).not.toContain("sig-booking-1");
	});

	it("updates applicant and start time before the interview starts", async () => {
		const { useCase, interviews } = setup("2027-01-10T00:00:00.000Z");
		await useCase.run({
			bookingId: "booking-1",
			applicantSlug: "ai-staff-a",
			startsAtIso: "2027-01-19T10:00:00.000Z",
		});
		const result = await useCase.run({
			bookingId: "booking-1",
			applicantSlug: "ai-staff-a",
			startsAtIso: "2027-01-20T11:00:00.000Z",
		});
		expect(result).toEqual({ ok: true, token: "sig-booking-1" });
		expect(interviews.rows.get("booking-1")?.startsAtIso).toBe(
			"2027-01-20T11:00:00.000Z",
		);
	});

	it("keeps the stored applicant and start time once the interview has started", async () => {
		const { useCase, interviews, clock } = setup("2027-01-10T00:00:00.000Z");
		await useCase.run({
			bookingId: "booking-1",
			applicantSlug: "ai-staff-a",
			startsAtIso: "2027-01-19T10:00:00.000Z",
		});
		clock.set("2027-01-19T10:00:00.000Z");
		const result = await useCase.run({
			bookingId: "booking-1",
			applicantSlug: "ai-staff-a",
			startsAtIso: "2027-01-25T10:00:00.000Z",
		});
		expect(result).toEqual({ ok: true, token: "sig-booking-1" });
		expect(interviews.rows.get("booking-1")?.startsAtIso).toBe(
			"2027-01-19T10:00:00.000Z",
		);
	});

	const rejectRows: {
		name: string;
		applicantSlug: string;
		startsAtIso: string;
		reason: "applicantNotFound" | "startsAtInvalid";
	}[] = [
		{
			name: "unknown applicant",
			applicantSlug: "missing",
			startsAtIso: "2027-01-19T10:00:00.000Z",
			reason: "applicantNotFound",
		},
		{
			name: "start time with a local offset",
			applicantSlug: "ai-staff-a",
			startsAtIso: "2027-01-19T10:00:00+09:00",
			reason: "startsAtInvalid",
		},
		{
			name: "start time that is not a date",
			applicantSlug: "ai-staff-a",
			startsAtIso: "tomorrow",
			reason: "startsAtInvalid",
		},
	];
	it.each(rejectRows)(
		"rejects $name",
		async ({ applicantSlug, startsAtIso, reason }) => {
			const { useCase, interviews } = setup("2027-01-10T00:00:00.000Z");
			const result = await useCase.run({
				bookingId: "booking-1",
				applicantSlug,
				startsAtIso,
			});
			expect(result).toEqual({ ok: false, reason });
			expect(interviews.rows.size).toBe(0);
		},
	);
});
