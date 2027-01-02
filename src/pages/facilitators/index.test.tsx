import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import FacilitatorsPage from "./index";

describe("facilitators page", () => {
	it("renders rows and posts a facilitator from the add dialog", async () => {
		const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
			if (init?.method === "POST")
				return Promise.resolve(
					new Response(JSON.stringify({ id: "fac-new" }), { status: 201 }),
				);
			return Promise.resolve(
				new Response(
					JSON.stringify({
						facilitators: [
							{
								id: "fac-1",
								name: "ファシリテーションボット",
								purpose: "進行",
								inviteEmail: "sales@facilitator.kakuu.example",
								joinedMeetingCount: 2,
								iconUrl: null,
							},
						],
					}),
				),
			);
		});
		vi.stubGlobal("fetch", fetchMock);
		render(<FacilitatorsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(
				screen.getByRole("row", { name: /ファシリテーションボット/ }),
			).toBeInTheDocument(),
		);
		expect(
			screen.queryByRole("columnheader", { name: "入った会議" }),
		).not.toBeInTheDocument();
		expect(screen.queryByText(/入った会議/)).not.toBeInTheDocument();
		const addButton = screen.getByRole("button", {
			name: /ファシリテーターを追加/,
		});
		expect(addButton.parentElement?.querySelector("h1")).toBeNull();
		expect(screen.getByText("2")).toBeInTheDocument();
		fireEvent.click(
			screen.getByRole("button", { name: /ファシリテーターを追加/ }),
		);
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("名前"), {
			target: { value: "新しい司会" },
		});
		fireEvent.change(screen.getByLabelText("用途"), {
			target: { value: "進行" },
		});
		fireEvent.change(screen.getByLabelText("招待用アドレス"), {
			target: { value: "new@facilitator.kakuu.example" },
		});
		fireEvent.click(screen.getByRole("button", { name: "追加" }));
		await waitFor(() =>
			expect(fetchMock).toHaveBeenCalledWith(
				"/api/facilitators",
				expect.objectContaining({ method: "POST" }),
			),
		);
	});

	it("renders facilitator cards for a narrow screen", async () => {
		Object.defineProperty(window, "innerWidth", {
			configurable: true,
			value: 390,
		});
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						facilitators: [
							{
								id: "fac-1",
								name: "ファシリテーションボット",
								purpose: "進行",
								inviteEmail: "meeting@kakuu.example",
								joinedMeetingCount: 1,
								iconUrl: null,
							},
						],
					}),
				),
			),
		);
		render(<FacilitatorsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByText("ファシリテーションボット")).toBeInTheDocument(),
		);
		expect(screen.getByRole("article")).toBeVisible();
	});
});
