import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import MeetingsPage from "./index";

const meeting = {
	id: "meeting-a6",
	title: "社内の試験の会議",
	startsAt: "2026-12-25T20:49:50Z",
	endsAt: "2026-12-25T20:54:50Z",
	status: "completedRecordingAndTranscript",
	organizationId: "org-root",
	facilitatorId: null,
	facilitatorName: null,
	thumbnailUrl: "/api/meetings/meeting-a6/thumbnail",
};

describe("meetings page", () => {
	const renderMeetings = async () => {
		const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
			const _url = String(input);
			if (init?.method === "PUT")
				return Promise.resolve(
					new Response(JSON.stringify({ meeting }), { status: 200 }),
				);
			return Promise.resolve(
				new Response(
					JSON.stringify({
						meetings: [meeting],
						organizations: [{ id: "org-root", name: "架空商事株式会社" }],
						facilitators: [{ id: "fac-1", name: "ファシリテーションボット" }],
						canChangeFacilitator: true,
					}),
					{ status: 200 },
				),
			);
		});
		vi.stubGlobal("fetch", fetchMock);
		history.replaceState(
			null,
			"",
			"/kakuu/meetings?q=試験&status=completedRecordingAndTranscript&organization=org-root",
		);
		render(<MeetingsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByText("社内の試験の会議")).toBeInTheDocument(),
		);
		return fetchMock;
	};

	it("renders fetched rows and sends URL filters", async () => {
		const fetchMock = await renderMeetings();
		expect(screen.getByRole("img")).toHaveAttribute(
			"src",
			meeting.thumbnailUrl,
		);
		expect(screen.getByText("—")).toBeInTheDocument();
		expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
			"q=%E8%A9%A6%E9%A8%93",
		);
	});

	it("keeps meeting titles as navigating links and renders no recording placeholder", async () => {
		const noRecordingMeeting = { ...meeting, thumbnailUrl: null };
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						meetings: [noRecordingMeeting],
						organizations: [],
						facilitators: [],
						canChangeFacilitator: false,
					}),
				),
			),
		);
		history.replaceState(null, "", "/kakuu/meetings");
		render(<MeetingsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByText(meeting.title)).toBeInTheDocument(),
		);
		const title = screen.getByRole("link", { name: meeting.title });
		expect(title).toHaveAttribute("href", "/kakuu/meetings/meeting-a6/minutes");
		expect(title.tagName).toBe("A");
		expect(screen.queryByText("録画なし")).not.toBeInTheDocument();
		const row = title.closest("tr");
		expect(row).not.toBeNull();
		expect(row?.querySelector("img")).toBeNull();
		expect(row?.querySelector("td")?.textContent?.trim()).toBe("");
	});

	it("sends status and facilitator changes", async () => {
		const fetchMock = await renderMeetings();
		fireEvent.change(screen.getByLabelText("すべての状態"), {
			target: { value: "scheduled" },
		});
		await waitFor(() => expect(location.search).toContain("status=scheduled"));
		fireEvent.change(screen.getByLabelText("ファシリテーター"), {
			target: { value: "fac-1" },
		});
		await waitFor(() =>
			expect(fetchMock).toHaveBeenCalledWith(
				"/api/meetings/meeting-a6/facilitator",
				expect.objectContaining({ method: "PUT" }),
			),
		);
	});

	it("does not offer facilitator changes when the permission is absent", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						meetings: [meeting],
						organizations: [],
						facilitators: [],
						canChangeFacilitator: false,
					}),
				),
			),
		);
		history.replaceState(null, "", "/kakuu/meetings");
		render(<MeetingsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByText("社内の試験の会議")).toBeInTheDocument(),
		);
		expect(screen.queryByLabelText("ファシリテーター")).not.toBeInTheDocument();
	});

	it("offers every design meeting status in the filter and keeps facilitator choice on mobile", async () => {
		Object.defineProperty(window, "innerWidth", {
			configurable: true,
			value: 390,
		});
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						meetings: [meeting],
						organizations: [],
						facilitators: [{ id: "fac-1", name: "ファシリテーションボット" }],
						canChangeFacilitator: true,
					}),
				),
			),
		);
		render(<MeetingsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByText("社内の試験の会議")).toBeInTheDocument(),
		);
		expect(
			screen.getByLabelText("すべての状態").querySelectorAll("option"),
		).toHaveLength(15);
		expect(screen.getAllByLabelText("ファシリテーター")).toHaveLength(1);
	});
});
