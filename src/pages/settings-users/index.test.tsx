const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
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

	it("keeps the user list visible when role loading is forbidden", async () => {
		api.mockImplementation((path: string) => {
			if (path === "/roles") return Promise.reject(new Error("403"));
			if (path === "/users")
				return Promise.resolve({
					users: [
						{
							id: "user-aoyama",
							name: "青山花子",
							email: "aoyama@example.com",
							organizationId: null,
							roleNames: [],
							status: "active",
						},
					],
				});
			return Promise.resolve({ organizations: [] });
		});

		render(<SettingsUsersPage tenantSlug="kakuu" />);

		expect(await screen.findByText("青山花子")).toBeInTheDocument();
	});

	it("includes the tenant identifier in each user link", async () => {
		api.mockImplementation((path: string) => {
			if (path === "/users")
				return Promise.resolve({
					users: [
						{
							id: "user-aoyama",
							name: "青山花子",
							email: "aoyama@example.com",
							organizationId: null,
							roleNames: [],
							status: "active",
						},
					],
				});
			return path === "/organizations"
				? Promise.resolve({ organizations: [] })
				: Promise.resolve({ roles: [] });
		});

		render(<SettingsUsersPage tenantSlug="kakuu" />);

		expect(
			await screen.findByRole("link", { name: "青山花子" }),
		).toHaveAttribute("href", "/kakuu/settings/users/user-aoyama");
	});
});
