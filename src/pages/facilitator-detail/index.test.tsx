const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import FacilitatorDetailPage from "./index";

const facilitator = {
	id: "fac-1",
	name: "ファシリテーションボット",
	purpose: "進行",
	inviteEmail: "sales@facilitator.kakuu.example",
	voice: "marin",
	iconUrl: null,
	cameraImageUrl: null,
	lines: Array.from({ length: 14 }, (_, index) => ({
		sceneKey: `scene-${index}`,
		text: `文${index}`,
		reading: null,
	})),
	facilitation: {
		opening: "開始",
		agendaHandOff: "議題",
		timeKeeping: "時間",
		closing: "終了",
		free: "自由",
	},
	joinCondition: "scheduled",
	joinTiming: "onTime",
	consentCriterion: "both",
};

describe("facilitator detail page", () => {
	const renderLines = async () => {
		const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
			Promise.resolve(new Response(JSON.stringify(facilitator))),
		);
		vi.stubGlobal("fetch", fetchMock);
		history.replaceState(null, "", "/kakuu/facilitators/fac-1/lines");
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="lines"
			/>,
		);
		await waitFor(() => expect(screen.getByText("話す文")).toBeInTheDocument());
		return fetchMock;
	};

	it("renders the URL tabs and every line input", async () => {
		await renderLines();
		expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
			"基本",
			"話す文",
			"進行",
			"入る会議",
		]);
		expect(screen.getAllByRole("textbox")).toHaveLength(28);
		expect(
			screen.getAllByRole("button", { name: "試聴" })[0],
		).toHaveTextContent("▶");
		expect(
			screen.queryByRole("columnheader", { name: "場面" }),
		).not.toBeInTheDocument();
		expect(
			screen
				.getAllByRole("textbox")
				.every((field) => field.tagName === "INPUT"),
		).toBe(true);
	});

	it.each(["話す文", "基本", "進行", "入る会議"])(
		"saves from the %s tab",
		async (tab) => {
			const fetchMock = await renderLines();
			fireEvent.click(screen.getByText(tab));
			fireEvent.click(screen.getByText("保存"));
			await waitFor(() =>
				expect(fetchMock).toHaveBeenCalledWith(
					expect.stringContaining("/facilitators/fac-1"),
					expect.objectContaining({ method: "PUT" }),
				),
			);
		},
	);

	it("uploads an image and reports voice preview failure", async () => {
		const fetchMock = vi.fn(
			(input: RequestInfo | URL, __init?: RequestInit) => {
				if (String(input).includes("voice-preview"))
					return Promise.resolve(
						new Response(JSON.stringify({ code: "generationFailed" }), {
							status: 502,
						}),
					);
				return Promise.resolve(new Response(JSON.stringify(facilitator)));
			},
		);
		vi.stubGlobal("fetch", fetchMock);
		vi.stubGlobal(
			"RTCPeerConnection",
			class {
				addTransceiver() {}
				async createOffer() {
					return { type: "offer", sdp: "offer-sdp" };
				}
				async setLocalDescription() {}
				localDescription = { sdp: "offer-sdp" };
			},
		);
		history.replaceState(null, "", "/kakuu/facilitators/fac-1");
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="basic"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("ファシリテーションボット")).toBeInTheDocument(),
		);
		const file = new File(["image"], "icon.png", { type: "image/png" });
		fireEvent.change(screen.getByLabelText("アイコン画像"), {
			target: { files: [file] },
		});
		await waitFor(() =>
			expect(fetchMock).toHaveBeenCalledWith(
				expect.stringContaining("/images/icon"),
				expect.objectContaining({ method: "PUT" }),
			),
		);
		fireEvent.click(screen.getByRole("tab", { name: "話す文" }));
		fireEvent.click(screen.getAllByRole("button", { name: /試聴/ })[0]);
		await waitFor(() =>
			expect(screen.getByText(/試聴に失敗/)).toBeInTheDocument(),
		);
		expect(
			screen
				.getAllByRole("button", { name: /試聴/ })[0]
				?.parentElement?.querySelector('[role="alert"]'),
		).not.toBeNull();
	});

	it("renders meeting settings as labeled multi-line textareas", async () => {
		const defaultMeetingSettings = {
			...facilitator,
			joinCondition: "always",
			joinTiming: "atStart",
			consentCriterion: "oneExternalParticipant",
		};
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(
					new Response(JSON.stringify(defaultMeetingSettings)),
				),
		);
		history.replaceState(null, "", "/kakuu/facilitators/fac-1/meetings");
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="meetings"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("入る会議")).toBeInTheDocument(),
		);
		const fields = [
			["入る会議の条件", "このアドレスがカレンダーの招待に入っている会議"],
			["入る時刻", "開始時刻ちょうど。主催者が入るまで待つ"],
			["同意の基準", "社外の参加者のうち1人が許可し、誰も断らない"],
		] as const;
		for (const [label, value] of fields) {
			const field = screen.getByRole("textbox", { name: label });
			expect(field.tagName).toBe("TEXTAREA");
			expect(field).toHaveValue(value);
		}
	});

	it("keeps an empty purpose editable and sends edited line and facilitation values", async () => {
		const emptyPurpose = { ...facilitator, purpose: "" };
		const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
			Promise.resolve(new Response(JSON.stringify(emptyPurpose))),
		);
		vi.stubGlobal("fetch", fetchMock);
		history.replaceState(null, "", "/kakuu/facilitators/fac-1/lines");
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="lines"
			/>,
		);
		await waitFor(() => expect(screen.getByText("話す文")).toBeInTheDocument());
		fireEvent.click(screen.getByRole("tab", { name: "話す文" }));
		fireEvent.change(screen.getAllByRole("textbox")[0], {
			target: { value: "変更した挨拶" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() => {
			const request = fetchMock.mock.calls.find(
				([, init]) => init?.method === "PUT",
			);
			expect(request?.[1]?.body).toContain("変更した挨拶");
		});
		fireEvent.click(screen.getByRole("tab", { name: "進行" }));
		fireEvent.change(screen.getAllByRole("textbox")[0], {
			target: { value: "変更した進行" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
	});

	it("plays the returned voice preview audio in the page", async () => {
		const fetchMock = vi.fn((input: RequestInfo | URL) =>
			Promise.resolve(
				String(input).includes("voice-preview")
					? new Response(JSON.stringify({ answerSdp: "answer-sdp" }))
					: new Response(JSON.stringify(facilitator)),
			),
		);
		vi.stubGlobal("fetch", fetchMock);
		vi.stubGlobal(
			"RTCPeerConnection",
			class {
				addTransceiver() {}
				async createOffer() {
					return { type: "offer", sdp: "offer-sdp" };
				}
				async setLocalDescription() {}
				localDescription = { sdp: "offer-sdp" };
			},
		);
		history.replaceState(null, "", "/kakuu/facilitators/fac-1/lines");
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="lines"
			/>,
		);
		await waitFor(() => expect(screen.getByText("話す文")).toBeInTheDocument());
		fireEvent.click(screen.getAllByRole("button", { name: /試聴/ })[0]);
		await waitFor(() => expect(screen.getByRole("audio")).toBeInTheDocument());
	});

	it("does not show unsaved facilitation defaults when the API returns empty fields", async () => {
		const emptyFacilitation = {
			...facilitator,
			facilitation: {
				opening: "",
				agendaHandOff: "",
				timeKeeping: "",
				closing: "",
				free: "",
			},
		};
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(new Response(JSON.stringify(emptyFacilitation))),
		);
		history.replaceState(null, "", "/kakuu/facilitators/fac-1/facilitation");
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="facilitation"
			/>,
		);
		await waitFor(() => expect(screen.getByText("進行")).toBeInTheDocument());
		expect(screen.getAllByRole("textbox").map((field) => field.value)).toEqual([
			"名乗り、録画と文字起こしの許可を伺い、本日の目的と進め方を確認する",
			"相手の課題を伺い終えたら「では弊社からご提案させてください」と担当者に渡す",
			"",
			"",
			"",
		]);
	});

	it("saves edited meeting settings", async () => {
		const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
			Promise.resolve(new Response(JSON.stringify(facilitator))),
		);
		vi.stubGlobal("fetch", fetchMock);
		history.replaceState(null, "", "/kakuu/facilitators/fac-1/meetings");
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="meetings"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("入る会議")).toBeInTheDocument(),
		);
		const fields = screen.getAllByRole("textbox");
		fireEvent.change(fields[0], { target: { value: "変更した参加条件" } });
		fireEvent.change(fields[1], { target: { value: "変更した参加時刻" } });
		fireEvent.change(fields[2], { target: { value: "変更した同意条件" } });
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() => {
			const request = fetchMock.mock.calls.find(
				([, init]) => init?.method === "PUT",
			);
			expect(request?.[1]?.body).toContain("変更した参加条件");
			expect(request?.[1]?.body).toContain("変更した参加時刻");
			expect(request?.[1]?.body).toContain("変更した同意条件");
		});
	});

	it("shows an empty state instead of a table with no rows when the facilitator has no lines", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(() =>
				Promise.resolve(
					new Response(JSON.stringify({ ...facilitator, lines: [] })),
				),
			),
		);
		history.replaceState(null, "", "/kakuu/facilitators/fac-1/lines");
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="lines"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("話す文はありません")).toBeInTheDocument(),
		);
		expect(screen.queryByRole("table")).toBeNull();
	});
});
