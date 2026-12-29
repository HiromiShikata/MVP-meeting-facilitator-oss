import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import MeetingDetailPresentation from "./MeetingDetailPresentation";

describe("meeting detail summary contract", () => {
	it("separates meeting time from status and participant count", () => {
		render(
			<MeetingDetailPresentation
				meeting={{
					title: "架空商事株式会社の会議",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					statusLabel: "完了（録画と文字起こし）",
					participantCount: 2,
				}}
				minutes={null}
				transcript={[]}
				consents={[]}
				canEditMinutes={false}
				canDelete={false}
				onSave={vi.fn()}
				onDraft={vi.fn()}
				onDelete={vi.fn()}
			/>,
		);
		const status = screen.getByText("完了（録画と文字起こし）", {
			selector: "span",
		});
		const participantCount = screen.getByText("参加者 2名", {
			selector: "span",
		});
		expect(status.parentElement).not.toBe(participantCount.parentElement);
	});
});
