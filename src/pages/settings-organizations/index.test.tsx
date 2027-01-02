import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SettingsOrganizationsPage from "./index";

const api = vi.fn((path: string) =>
	Promise.resolve(
		path === "/organizations"
			? {
					organizations: [
						{ id: "root", name: "架空商事株式会社", parentId: null },
					],
				}
			: { users: [] },
	),
);

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: (path: string, init?: RequestInit) => api(path, init),
}));

describe("organization screen contract", () => {
	it("previews the uploaded CSV values and validation errors", async () => {
		render(<SettingsOrganizationsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByText("CSV をアップロード")).toBeInTheDocument(),
		);
		fireEvent.click(screen.getByText("CSV をアップロード"));
		fireEvent.change(
			document.querySelector('input[type="file"]') as HTMLInputElement,
			{
				target: {
					files: [
						new File(
							["組織名,親の組織名\n開発,架空商事株式会社\n営業,存在しない組織"],
							"organizations.csv",
							{ type: "text/csv" },
						),
					],
				},
			},
		);
		await waitFor(() =>
			expect(screen.getByText("CSV のアップロード確認")).toBeInTheDocument(),
		);
		expect(screen.getByText("開発")).toBeInTheDocument();
		expect(screen.getByText("営業")).toBeInTheDocument();
		expect(screen.getByText("エラーの行")).toBeInTheDocument();
	});

	it("keeps the organization tree visible without a raw file input", async () => {
		render(<SettingsOrganizationsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByRole("heading", { name: "組織" })).toBeInTheDocument(),
		);
		expect(screen.getByText("└ 架空商事株式会社")).toBeInTheDocument();
		expect(document.querySelector('input[type="file"]')).not.toBeVisible();
	});

	it("marks a parent outside the visible organizations in the downloaded CSV", async () => {
		api.mockImplementation((path: string) =>
			Promise.resolve(
				path === "/organizations"
					? {
							organizations: [
								{ id: "development", name: "開発", parentId: "root" },
								{ id: "design", name: "設計", parentId: "development" },
							],
						}
					: { users: [] },
			),
		);
		const blobs: Blob[] = [];
		vi.stubGlobal(
			"URL",
			Object.assign(URL, {
				createObjectURL: (blob: Blob) => {
					blobs.push(blob);
					return "blob:organizations";
				},
				revokeObjectURL: () => undefined,
			}),
		);
		render(<SettingsOrganizationsPage tenantSlug="kakuu" />);
		await screen.findByText("└ 開発");
		fireEvent.click(screen.getByText("CSV をダウンロード"));
		expect(await blobs[0]?.text()).toBe(
			"組織名,親の組織名\n開発,表示できない組織\n設計,開発",
		);
	});
});
