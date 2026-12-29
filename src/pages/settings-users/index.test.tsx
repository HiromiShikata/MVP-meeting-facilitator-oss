import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SettingsUsersPage from "./index";

const api = vi.fn((path: string) =>
	Promise.resolve(
		path === "/users"
			? { users: [], organizations: [], roles: [] }
			: path === "/organizations"
				? { organizations: [] }
				: { roles: [] },
	),
);

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: (path: string) => api(path),
}));

describe("user CSV confirmation contract", () => {
	it("shows the uploaded file values and validation errors", async () => {
		render(<SettingsUsersPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "CSV をアップロード" }),
			).toBeInTheDocument(),
		);
		fireEvent.change(
			document.querySelector('input[type="file"]') as HTMLInputElement,
			{
				target: {
					files: [
						new File(
							[
								"氏名,メール,所属の組織名,ロール名\n白石美咲,shiraishi@example.com,存在しない組織,Owner",
							],
							"users.csv",
							{ type: "text/csv" },
						),
					],
				},
			},
		);
		await waitFor(() =>
			expect(screen.getByText("CSV のアップロード確認")).toBeInTheDocument(),
		);
		expect(screen.getByText("白石美咲")).toBeInTheDocument();
		expect(screen.getByText(/組織が存在しません/)).toBeInTheDocument();
	});
});
