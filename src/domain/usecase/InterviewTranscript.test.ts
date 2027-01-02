import { describe, expect, it } from "vitest";
import { InterviewTranscriptAppend } from "./InterviewTranscriptAppend";
import { InterviewTranscriptRefuse } from "./InterviewTranscriptRefuse";
import {
	fakeHashOf,
	FixedInterviewClock,
	InMemoryInterviewRepository,
	InMemoryInterviewTranscriptRepository,
} from "./testing/inMemoryInterviewRepositories";

const line = (sequence: number, text: string) => ({
	bookingId: "booking-1",
	sequence,
	speaker: "visitor" as const,
	text,
	spokenAtIso: "2027-01-19T10:06:00.000Z",
});

const setup = () => {
	const interviews = new InMemoryInterviewRepository();
	void interviews.save({
		bookingId: "booking-1",
		applicantSlug: "ai-staff-a",
		startsAtIso: "2027-01-19T10:00:00.000Z",
		tokenHash: fakeHashOf("sig-booking-1"),
		status: "inProgress",
		endReason: null,
		deviceClaimHash: "device-a",
		transcriptRefusedAt: null,
		humanInterviewStartsAtIso: null,
	});
	const transcripts = new InMemoryInterviewTranscriptRepository();
	const clock = new FixedInterviewClock("2027-01-19T10:06:00.000Z");
	return {
		interviews,
		transcripts,
		append: new InterviewTranscriptAppend({ interviews, transcripts }),
		refuse: new InterviewTranscriptRefuse({ interviews, transcripts, clock }),
	};
};

describe("InterviewTranscriptAppend", () => {
	it("stores the lines for the interview", async () => {
		const { append, transcripts } = setup();
		const result = await append.run({
			bookingId: "booking-1",
			lines: [line(1, "hello"), line(2, "hi")],
		});
		expect(result).toEqual({ ok: true });
		expect(await transcripts.listByBookingId("booking-1")).toHaveLength(2);
	});

	it("rejects later lines after the visitor refused the transcript", async () => {
		const { append, refuse, transcripts } = setup();
		await append.run({ bookingId: "booking-1", lines: [line(1, "hello")] });
		await refuse.run({ bookingId: "booking-1" });
		const result = await append.run({
			bookingId: "booking-1",
			lines: [line(2, "later")],
		});
		expect(result).toEqual({ ok: false, reason: "transcriptRefused" });
		expect(await transcripts.listByBookingId("booking-1")).toEqual([]);
	});
});

describe("InterviewTranscriptRefuse", () => {
	it("deletes the stored lines and records the refusal time", async () => {
		const { append, refuse, transcripts, interviews } = setup();
		await append.run({ bookingId: "booking-1", lines: [line(1, "hello")] });
		const result = await refuse.run({ bookingId: "booking-1" });
		expect(result).toEqual({ ok: true });
		expect(await transcripts.listByBookingId("booking-1")).toEqual([]);
		expect(interviews.rows.get("booking-1")?.transcriptRefusedAt).toBe(
			"2027-01-19T10:06:00.000Z",
		);
	});

	it("is idempotent when the visitor refuses twice", async () => {
		const { refuse, interviews } = setup();
		await refuse.run({ bookingId: "booking-1" });
		const again = await refuse.run({ bookingId: "booking-1" });
		expect(again).toEqual({ ok: true });
		expect(interviews.rows.get("booking-1")?.transcriptRefusedAt).toBe(
			"2027-01-19T10:06:00.000Z",
		);
	});
});
