import { describe, expect, it } from "vitest";
import { InterviewReportSend } from "./InterviewReportSend";
import {
	FakeInterviewReportGenerator,
	fakeHashOf,
	FixedInterviewClock,
	InMemoryInterviewReportRepository,
	InMemoryInterviewRepository,
	InMemoryInterviewTranscriptRepository,
	RecordingMailSender,
} from "./testing/inMemoryInterviewRepositories";

const recipient = "reports@example.invalid";

const setup = (transcriptRefusedAt: string | null) => {
	const interviews = new InMemoryInterviewRepository();
	void interviews.save({
		bookingId: "booking-1",
		applicantSlug: "ai-staff-a",
		startsAtIso: "2027-01-19T10:00:00.000Z",
		tokenHash: fakeHashOf("sig-booking-1"),
		status: "finished",
		endReason: "completed",
		deviceClaimHash: "device-a",
		transcriptRefusedAt,
		humanInterviewStartsAtIso: null,
	});
	const transcripts = new InMemoryInterviewTranscriptRepository();
	void transcripts.append("booking-1", [
		{
			bookingId: "booking-1",
			sequence: 1,
			speaker: "visitor",
			text: "Monthly closing takes two days.",
			spokenAtIso: "2027-01-19T10:06:00.000Z",
		},
	]);
	const reports = new InMemoryInterviewReportRepository();
	const generator = new FakeInterviewReportGenerator();
	const mail = new RecordingMailSender();
	const clock = new FixedInterviewClock("2027-01-19T10:45:00.000Z");
	const useCase = new InterviewReportSend({
		interviews,
		transcripts,
		reports,
		generator,
		mail,
		recipientAddress: recipient,
		clock,
	});
	return { useCase, reports, generator, mail };
};

describe("InterviewReportSend", () => {
	it("mails the report fields and the transcript to the configured address", async () => {
		const { useCase, mail, reports, generator } = setup(null);
		const result = await useCase.run({ bookingId: "booking-1" });
		expect(result).toEqual({ ok: true, status: "sent" });
		expect(generator.calls).toHaveLength(1);
		expect(mail.sent).toHaveLength(1);
		expect(mail.sent[0]?.to).toBe(recipient);
		expect(mail.sent[0]?.text).toContain("経理の月次締め");
		expect(mail.sent[0]?.text).toContain("Monthly closing takes two days.");
		expect(reports.rows.get("booking-1")?.mailedAtIso).toBe(
			"2027-01-19T10:45:00.000Z",
		);
	});

	it("mails only the refusal and the next promise when the transcript was refused", async () => {
		const { useCase, mail, generator } = setup("2027-01-19T10:06:00.000Z");
		const result = await useCase.run({ bookingId: "booking-1" });
		expect(result).toEqual({ ok: true, status: "sent" });
		expect(generator.calls).toHaveLength(0);
		expect(mail.sent[0]?.text).toContain("記録は残しません");
		expect(mail.sent[0]?.text).not.toContain("経理の月次締め");
	});

	it("keeps an unsent report and sends it again on retry", async () => {
		const { useCase, mail, reports } = setup(null);
		mail.failNext = true;
		const failed = await useCase.run({ bookingId: "booking-1" });
		expect(failed).toEqual({ ok: false, reason: "mailFailed" });
		expect(reports.rows.get("booking-1")?.mailedAtIso).toBeNull();
		const retried = await useCase.retryUnsent();
		expect(retried).toEqual({ sent: ["booking-1"], failed: [] });
		expect(reports.rows.get("booking-1")?.mailedAtIso).not.toBeNull();
	});
});
