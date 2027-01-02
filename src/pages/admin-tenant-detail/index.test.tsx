import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AdminTenantDetailPage from "./index";

const api = vi.fn((path: string, _init?: RequestInit) =>
	Promise.resolve(
		path === "/admin/tenants/kakuu"
			? {
					companyName: "架空商事株式会社",
					slug: "kakuu",
					ownerName: "青山花子",
				}
			: {},
	),
);

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: (path: string, init?: RequestInit) => api(path, init),
}));

describe("admin tenant detail screen contract", () => {
	it("shows the owner name returned by the API and saves the slug", async () => {
		render(<AdminTenantDetailPage tenantSlug="kakuu" slug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByLabelText("Owner")).toHaveValue("青山花子"),
		);
		fireEvent.change(screen.getByLabelText("英字名"), {
			target: { value: "updated-tenant" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(api).toHaveBeenCalledWith(
				"/admin/tenants/kakuu",
				expect.objectContaining({
					method: "PUT",
					body: JSON.stringify({
						companyName: "架空商事株式会社",
						slug: "updated-tenant",
					}),
				}),
			),
		);
	});
});
