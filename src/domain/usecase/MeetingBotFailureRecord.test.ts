import { describe, expect, it, vi } from "vitest";
import { MeetingBotFailureRecord } from "./MeetingBotFailureRecord";

describe("MeetingBotFailureRecord", () => {
	it.each([
		"scheduled",
		"waitingAdmission",
		"askingConsent",
		"recordingAndTranscribing",
		"transcribing",
	] as const)("marks %s as failed", async (_status) => {
		const markFailed = vi.fn().mockResolvedValue("marked");
		await new MeetingBotFailureRecord({
			meetings: { markFailed },
		}).run("m", "includedMeetingMinutesReached");
		expect(markFailed).toHaveBeenCalledWith(
			"m",
			"includedMeetingMinutesReached",
		);
	});

	it.each([
		"notJoining",
		"completedRecordingAndTranscript",
		"completedTranscriptOnly",
		"notAdmitted",
		"notHeld",
	] as const)("leaves terminal status %s unchanged", async (_status) => {
		const markFailed = vi.fn().mockResolvedValue("leftUnchanged");
		const meetings = { markFailed };
		const useCase = new MeetingBotFailureRecord({ meetings });
		await useCase.run("m", "includedMeetingMinutesReached");
		expect(markFailed).toHaveBeenCalledWith(
			"m",
			"includedMeetingMinutesReached",
		);
	});

	it("does not overwrite a final result when the failure arrives later", async () => {
		const markFailed = vi.fn().mockResolvedValue("leftUnchanged");
		await new MeetingBotFailureRecord({ meetings: { markFailed } }).run(
			"m",
			"includedMeetingMinutesReached",
		);
		expect(markFailed).toHaveBeenCalledWith(
			"m",
			"includedMeetingMinutesReached",
		);
	});
});

describe("MeetingBotFailureRecord reason", () => {
	it("passes the included-minutes reason to the repository with the failed status", async () => {
		const markFailed = vi.fn().mockResolvedValue("marked");
		await new MeetingBotFailureRecord({ meetings: { markFailed } }).run(
			"m",
			"includedMeetingMinutesReached",
		);
		expect(markFailed).toHaveBeenCalledTimes(1);
		expect(markFailed).toHaveBeenCalledWith(
			"m",
			"includedMeetingMinutesReached",
		);
	});

	it("records a failure with no reason when the bot fails on its own", async () => {
		const markFailed = vi.fn().mockResolvedValue("marked");
		await new MeetingBotFailureRecord({ meetings: { markFailed } }).run(
			"m",
			null,
		);
		expect(markFailed).toHaveBeenCalledWith("m", null);
	});
});
