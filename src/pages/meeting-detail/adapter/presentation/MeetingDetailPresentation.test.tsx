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

	it("shows one consent tab and a play control before recording playback", () => {
		render(
			<MeetingDetailPresentation
				meeting={{
					title: "架空商事株式会社の会議",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					statusLabel: "完了（録画と文字起こし）",
					participantCount: 2,
				}}
				minutes={{
					version: 2,
					state: "confirmed",
					content: {
						summary: [],
						decisions: [],
						openItems: [],
						nextActions: [],
					},
				}}
				transcript={[]}
				consents={[]}
				canEditMinutes={false}
				canDelete={true}
				recording={{ thumbnailUrl: "/thumbnail", url: "/recording" }}
				onSave={vi.fn()}
				onDraft={vi.fn()}
				onDelete={vi.fn()}
			/>,
		);
		expect(screen.getAllByRole("tab", { name: "同意" })).toHaveLength(1);
		expect(screen.getByRole("button", { name: "再生" })).toBeInTheDocument();
	});
});

describe("meeting detail camera picture note", () => {
	const baseProps = {
		meeting: {
			title: "架空商事株式会社の会議",
			startsAt: "2026-12-25T20:49:50Z",
			endsAt: "2026-12-25T20:54:50Z",
			statusLabel: "完了（録画と文字起こし）",
			participantCount: 2,
		},
		minutes: null,
		transcript: [],
		consents: [],
		canEditMinutes: false,
		canDelete: false,
		onSave: vi.fn(),
		onDraft: vi.fn(),
		onDelete: vi.fn(),
	};

	it("says the meeting ran without the picture when it could not be fetched", () => {
		render(
			<MeetingDetailPresentation
				{...baseProps}
				cameraImageUnavailableReason="fetchFailed"
			/>,
		);
		expect(
			screen.getByText(
				"カメラの画像を取得できなかったため、画像なしで会議を行いました。",
			),
		).toBeTruthy();
	});

	it("says the picture is neither PNG nor JPEG when its format is unsupported", () => {
		render(
			<MeetingDetailPresentation
				{...baseProps}
				cameraImageUnavailableReason="unsupportedFormat"
			/>,
		);
		expect(
			screen.getByText(
				"カメラの画像が PNG でも JPEG でもないため、画像なしで会議を行いました。",
			),
		).toBeTruthy();
	});

	it("says the meeting did not join because the included minutes ran out", () => {
		render(
			<MeetingDetailPresentation
				{...baseProps}
				botFailureReason="includedMeetingMinutesReached"
			/>,
		);
		expect(
			screen.getByText(
				"会議時間の上限に達したため、参加しませんでした。",
			),
		).toBeTruthy();
	});

	it("shows no cap sentence when no failure reason is recorded", () => {
		render(<MeetingDetailPresentation {...baseProps} />);
		expect(screen.queryByText(/会議時間の上限/)).toBeNull();
	});

	it("shows no camera picture note when no reason is recorded", () => {
		render(<MeetingDetailPresentation {...baseProps} />);
		expect(screen.queryByText(/カメラの画像/)).toBeNull();
	});
});
