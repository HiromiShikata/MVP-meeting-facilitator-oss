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
		const readingFields = screen.getAllByRole("textbox", {
			name: "読みの指定",
		});
		expect(readingFields.map((field) => field.tagName)).toEqual(
			Array(14).fill("INPUT"),
		);
		expect(
			screen
				.getAllByRole("textbox")
				.filter((field) => !readingFields.includes(field))
				.map((field) => field.tagName),
		).toEqual(Array(14).fill("TEXTAREA"));
	});

	it.each(["話す文", "基本", "進行"])("saves from the %s tab", async (tab) => {
		const fetchMock = await renderLines();
		fireEvent.click(screen.getByText(tab));
		fireEvent.click(screen.getByText("保存"));
		await waitFor(() =>
			expect(fetchMock).toHaveBeenCalledWith(
				expect.stringContaining("/facilitators/fac-1"),
				expect.objectContaining({ method: "PUT" }),
			),
		);
	});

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
		const webpCamera = new File(["image"], "camera.webp", {
			type: "image/webp",
		});
		fireEvent.change(screen.getByLabelText(/カメラに出す画像/), {
			target: { files: [webpCamera] },
		});
		await waitFor(() =>
			expect(
				screen.getByText("カメラの画像は PNG か JPEG にしてください"),
			).toBeInTheDocument(),
		);
		expect(fetchMock).not.toHaveBeenCalledWith(
			expect.stringContaining("/images/camera"),
			expect.anything(),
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

	it.each([
		["current", "always", "atStart", "oneExternalParticipant"],
		["previously stored", "scheduled", "onTime", "both"],
	])(
		"states the meeting join behaviour as read-only sentences with %s values",
		async (_name, joinCondition, joinTiming, consentCriterion) => {
			vi.stubGlobal(
				"fetch",
				vi.fn().mockResolvedValue(
					new Response(
						JSON.stringify({
							...facilitator,
							joinCondition,
							joinTiming,
							consentCriterion,
						}),
					),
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
				expect(screen.getByText("入る会議の条件")).toBeVisible(),
			);
			for (const text of [
				"入る時刻",
				"同意の基準",
				"このアドレスがカレンダーの招待に入っている会議",
				"開始時刻ちょうど。主催者が入るまで待つ",
				"社外の参加者のうち1人が許可し、誰も断らない",
			])
				expect(screen.getByText(text)).toBeVisible();
			expect(screen.queryAllByRole("textbox")).toHaveLength(0);
			expect(screen.queryAllByRole("combobox")).toHaveLength(0);
			expect(document.querySelector("input, textarea, select")).toBeNull();
			expect(document.querySelector("[contenteditable]")).toBeNull();
			expect(screen.queryByRole("button", { name: "保存" })).toBeNull();
		},
	);

	it("limits image uploads to PNG and JPEG and shows a message when the server refuses one", async () => {
		const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
			if (String(input).includes("/images/") && init?.method === "PUT")
				return Promise.resolve(
					new Response(JSON.stringify({ code: "invalidReference" }), {
						status: 400,
					}),
				);
			return Promise.resolve(new Response(JSON.stringify(facilitator)));
		});
		vi.stubGlobal("fetch", fetchMock);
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
		const icon = screen.getByLabelText("アイコン画像");
		expect(icon.getAttribute("accept")).toBe("image/png,image/jpeg");
		expect(screen.getByText(/PNG と JPEG だけ/)).toBeInTheDocument();
		fireEvent.change(icon, {
			target: {
				files: [new File(["image"], "icon.webp", { type: "image/webp" })],
			},
		});
		await waitFor(() =>
			expect(screen.getByRole("alert")).toHaveTextContent(
				"画像を保存できませんでした",
			),
		);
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

	it("shows empty saved progression values as empty fields", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						...facilitator,
						facilitation: {
							opening: "",
							agendaHandOff: "",
							timeKeeping: "",
							closing: "",
							free: "",
						},
					}),
				),
			),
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
		expect(
			screen
				.getAllByRole("textbox")
				.map((field) => (field as HTMLTextAreaElement).value),
		).toEqual(["", "", "", "", ""]);
	});

	const renderStored = async (
		tab: "lines" | "facilitation",
		initial: unknown,
	) => {
		let stored = JSON.stringify(initial);
		const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
			if (init?.method === "PUT") stored = String(init.body);
			return Promise.resolve(new Response(stored));
		});
		vi.stubGlobal("fetch", fetchMock);
		history.replaceState(null, "", `/kakuu/facilitators/fac-1/${tab}`);
		const view = render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab={tab}
			/>,
		);
		await waitFor(() => expect(screen.getByText("保存")).toBeInTheDocument());
		return { view, saved: () => JSON.parse(stored) };
	};

	it("keeps a progression field empty after saving it empty and showing it again", async () => {
		const first = await renderStored("facilitation", facilitator);
		for (const label of ["最初の挨拶と進め方の確認", "議題の区切りと渡し方"])
			fireEvent.change(screen.getByLabelText(label), {
				target: { value: "" },
			});
		expect(screen.getByLabelText("最初の挨拶と進め方の確認")).toHaveValue("");
		expect(screen.getByLabelText("議題の区切りと渡し方")).toHaveValue("");
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(first.saved().facilitation).toEqual({
				...facilitator.facilitation,
				opening: "",
				agendaHandOff: "",
			}),
		);
		first.view.unmount();
		await renderStored("facilitation", first.saved());
		expect(screen.getByLabelText("最初の挨拶と進め方の確認")).toHaveValue("");
		expect(screen.getByLabelText("議題の区切りと渡し方")).toHaveValue("");
		expect(screen.getByLabelText("タイムキーピング")).toHaveValue("時間");
	});

	const oneLine = (reading: { term: string; yomi: string } | null) => ({
		...facilitator,
		lines: [{ sceneKey: "closing", text: "締めます", reading }],
	});
	const readingField = () =>
		screen.getByRole("textbox", { name: "読みの指定" }) as HTMLInputElement;
	const typeByCharacter = (text: string) => {
		for (const character of text) {
			const expected = readingField().value + character;
			fireEvent.change(readingField(), { target: { value: expected } });
			expect(readingField().value).toBe(expected);
		}
	};

	it("shows an empty reading as an empty field without an example value", async () => {
		await renderStored("lines", oneLine(null));
		expect(readingField().value).toBe("");
		expect(screen.queryByDisplayValue("架空商事 → かくうしょうじ")).toBeNull();
	});

	it("shows a saved reading as its field value", async () => {
		await renderStored("lines", oneLine({ term: "議事録", yomi: "ぎじろく" }));
		expect(readingField().value).toBe("議事録 → ぎじろく");
	});

	it("stores a reading typed character by character", async () => {
		const { saved } = await renderStored("lines", oneLine(null));
		typeByCharacter("議事録 → ぎじろく");
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(saved().lines[0].reading).toEqual({
				term: "議事録",
				yomi: "ぎじろく",
			}),
		);
	});

	it.each(["", "議事録", "議事録 → ", " → ぎじろく"])(
		"stores no reading for the empty or incomplete input %j",
		async (input) => {
			const { saved } = await renderStored(
				"lines",
				oneLine({ term: "会議", yomi: "かいぎ" }),
			);
			fireEvent.change(readingField(), { target: { value: input } });
			expect(readingField().value).toBe(input);
			fireEvent.click(screen.getByRole("button", { name: "保存" }));
			await waitFor(() => expect(saved().lines[0].reading).toBeNull());
		},
	);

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
