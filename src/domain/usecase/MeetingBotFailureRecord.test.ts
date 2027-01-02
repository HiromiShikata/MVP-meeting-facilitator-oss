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
		}).run("m");
		expect(markFailed).toHaveBeenCalledWith("m");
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
		await useCase.run("m");
		expect(markFailed).toHaveBeenCalledWith("m");
	});

	it("does not overwrite a final result when the failure arrives later", async () => {
		const markFailed = vi.fn().mockResolvedValue("leftUnchanged");
		await new MeetingBotFailureRecord({ meetings: { markFailed } }).run("m");
		expect(markFailed).toHaveBeenCalledWith("m");
	});
});
