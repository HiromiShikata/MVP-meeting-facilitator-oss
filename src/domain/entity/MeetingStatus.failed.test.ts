import { describe, expect, it } from "vitest";
import { MeetingStatusLabelGet } from "./MeetingStatus";

describe("failed meeting status", () => {
	it("has the required user-facing label", () => {
		expect(MeetingStatusLabelGet("failed")).toBe("記録できませんでした");
	});
});
