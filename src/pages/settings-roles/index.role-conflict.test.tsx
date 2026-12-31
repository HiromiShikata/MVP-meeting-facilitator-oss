const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SettingsRolesPage from "./index";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: vi.fn((path: string, init?: RequestInit) => {
		if (path === "/roles" && init?.method === undefined)
			return Promise.resolve({
				roles: [{ id: "role-owner", name: "Owner", permissions: [] }],
			});
		const rejected = Promise.reject(new Error("409"));
		rejected.catch(() => undefined);
		return rejected;
	}),
}));

describe("settings roles conflict handling", () => {
	it("keeps the name and dialog open with a conflict message when the API returns 409", async () => {
		render(<SettingsRolesPage tenantSlug="kakuu" />);
		fireEvent.click(
			await screen.findByRole("button", { name: "ロールを追加" }),
		);
		const nameField = screen.getByLabelText("名前");
		fireEvent.change(nameField, { target: { value: "Owner" } });
		fireEvent.click(screen.getByRole("button", { name: "保存" }));

		await waitFor(
			() =>
				expect(screen.getByText(/すでに.*使われています/)).toBeInTheDocument(),
			{ timeout: 1000 },
		);
		expect(nameField).toHaveValue("Owner");
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(vi.mocked(facilitatorApiClient)).toHaveBeenCalledWith(
			"/roles",
			expect.objectContaining({ method: "POST" }),
		);
	});
});
