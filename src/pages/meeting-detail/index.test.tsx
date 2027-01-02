import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MeetingDetailPage from "./index";

const detail = {
	meeting: {
		id: "meeting-a6",
		title: "社内の試験の会議",
		startsAt: "2026-12-25T20:49:50Z",
		endsAt: "2026-12-25T20:54:50Z",
		status: "completedRecordingAndTranscript",
		statusLabel: "完了（録画と文字起こし）",
		participantCount: 2,
	},
	recording: {
		url: "/api/meetings/meeting-a6/recording",
		thumbnailUrl: "/thumb.jpg",
		durationSeconds: 300,
	},
	minutes: {
		version: 1,
		state: "draft",
		content: {
			summary: ["確認"],
			decisions: ["決定"],
			openItems: ["宿題"],
			nextActions: ["次回"],
		},
	},
	transcript: [
		{
			spokenAt: "2026-12-25T20:50:56Z",
			speaker: "白石美咲",
			text: "試験の確認です",
		},
		{ spokenAt: "2026-12-25T20:51:10Z", speaker: null, text: "記録なし話者" },
	],
	consents: [
		{
			askedAt: "2026-12-25T20:50:00Z",
			askedText: "録画と文字起こしを行って良いでしょうか？",
			answerText: "はい",
			judgement: "granted",
			speakerName: "白石美咲",
		},
	],
	canEditMinutes: true,
	canDelete: true,
};

describe("meeting detail page", () => {
	beforeEach(() => {
		history.replaceState(
			null,
			"",
			"/kakuu/meetings/meeting-a6/transcript?q=試験",
		);
	});

	it("renders the URL-selected transcript tab and filters transcript rows", async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValue(new Response(JSON.stringify(detail)));
		vi.stubGlobal("fetch", fetchMock);
		render(
			<MeetingDetailPage
				tenantSlug="kakuu"
				meetingId="meeting-a6"
				tab="transcript"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("試験の確認です")).toBeInTheDocument(),
		);
		expect(screen.getByRole("video")).toHaveAttribute("poster", "/thumb.jpg");
		expect(screen.getByRole("tab", { name: "文字起こし" })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		expect(screen.getByText("20:50:56")).toBeInTheDocument();
		fireEvent.change(
			screen.getByRole("textbox", { name: "文字起こしを検索" }),
			{ target: { value: "存在しない" } },
		);
		await waitFor(() =>
			expect(location.search).toContain(
				"q=%E5%AD%98%E5%9C%A8%E3%81%97%E3%81%AA%E3%81%84",
			),
		);
		expect(screen.queryByText("試験の確認です")).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("tab", { name: "同意" }));
		expect(screen.getByText("同意")).toBeInTheDocument();
	});

	it("edits, confirms, drafts with a visible failure, and deletes records after confirmation", async () => {
		const fetchMock = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
			const url = String(input);
			if (url.endsWith("/minutes/draft"))
				return Promise.resolve(
					new Response(JSON.stringify({ code: "generationFailed" }), {
						status: 502,
					}),
				);
			if (url.endsWith("/records"))
				return Promise.resolve(new Response(null, { status: 204 }));
			return Promise.resolve(new Response(JSON.stringify(detail)));
		});
		vi.stubGlobal("fetch", fetchMock);
		vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));
		render(
			<MeetingDetailPage
				tenantSlug="kakuu"
				meetingId="meeting-a6"
				tab="minutes"
			/>,
		);
		await waitFor(() => expect(screen.getByText("確認")).toBeInTheDocument());
		fireEvent.click(screen.getByRole("button", { name: "編集" }));
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(fetchMock).toHaveBeenCalledWith(
				expect.stringContaining("/minutes"),
				expect.objectContaining({ method: "PUT" }),
			),
		);
		fireEvent.click(screen.getByRole("button", { name: "確定" }));
		await waitFor(() =>
			expect(fetchMock).toHaveBeenCalledWith(
				expect.stringContaining("/minutes"),
				expect.objectContaining({ method: "PUT" }),
			),
		);
		fireEvent.click(screen.getByRole("button", { name: "記録を削除" }));
		await waitFor(() =>
			expect(fetchMock).toHaveBeenCalledWith(
				expect.stringContaining("/records"),
				expect.objectContaining({ method: "DELETE" }),
			),
		);
		fireEvent.click(screen.getByRole("button", { name: "下書きを作る" }));
		await waitFor(() =>
			expect(screen.getByText(/議事録の作成に失敗/)).toBeInTheDocument(),
		);
	});

	it("shows the empty consent state", async () => {
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(
					new Response(JSON.stringify({ ...detail, consents: [] })),
				),
		);
		render(
			<MeetingDetailPage
				tenantSlug="kakuu"
				meetingId="meeting-a6"
				tab="consents"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("記録なし")).toBeInTheDocument(),
		);
	});

	it("offers one editable draft action without a version when minutes are absent", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						...detail,
						minutes: null,
						transcript: [
							{ spokenAt: "2026-12-25T20:50:56Z", speaker: null, text: "発言" },
						],
					}),
				),
			),
		);
		render(
			<MeetingDetailPage
				tenantSlug="kakuu"
				meetingId="meeting-a6"
				tab="minutes"
			/>,
		);
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "下書きを作る" }),
			).toBeInTheDocument(),
		);
		expect(
			screen.getAllByRole("button", { name: "下書きを作る" }),
		).toHaveLength(1);
		expect(screen.queryByText(/第\d+版/)).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "編集" })).toBeInTheDocument();
	});

	it("shows an empty state when the minutes tab has no minutes", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						...detail,
						minutes: null,
						transcript: [
							{ spokenAt: "2026-12-25T20:50:56Z", speaker: null, text: "発言" },
						],
						canEditMinutes: true,
					}),
				),
			),
		);
		render(
			<MeetingDetailPage
				tenantSlug="kakuu"
				meetingId="meeting-a6"
				tab="minutes"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("議事録はありません")).toBeVisible(),
		);
	});

	it("removes the recording and records from the visible detail after deletion", async () => {
		const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
			Promise.resolve(
				init?.method === "DELETE"
					? new Response(null, { status: 204 })
					: new Response(JSON.stringify(detail)),
			),
		);
		vi.stubGlobal("fetch", fetchMock);
		vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));
		render(
			<MeetingDetailPage
				tenantSlug="kakuu"
				meetingId="meeting-a6"
				tab="minutes"
			/>,
		);
		await waitFor(() => expect(screen.getByRole("video")).toBeInTheDocument());
		fireEvent.click(screen.getByRole("button", { name: "記録を削除" }));
		await waitFor(() =>
			expect(screen.queryByRole("video")).not.toBeInTheDocument(),
		);
	});
});
