import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SettingsRolesPage from "./index";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: vi.fn().mockResolvedValue({
		roles: [
			{
				id: "role-owner",
				name: "Owner",
				permissions: ["meeting.read"],
				memberCount: 3,
			},
		],
	}),
}));

describe("role list screen contract", () => {
	it("shows the member count returned for each role", async () => {
		render(<SettingsRolesPage tenantSlug="kakuu" />);
		await waitFor(() => expect(screen.getByText("Owner")).toBeInTheDocument());
		expect(screen.getByText("3")).toBeInTheDocument();
	});

	it("shows all eleven permissions for SuperAdmin", async () => {
		vi.mocked(facilitatorApiClient).mockResolvedValueOnce({
			roles: [
				{
					id: "super-admin",
					name: "SuperAdmin",
					permissions: [],
					memberCount: 1,
				},
			],
		});
		render(<SettingsRolesPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByText("SuperAdmin")).toBeInTheDocument(),
		);
		expect(screen.getByText("11")).toBeInTheDocument();
	});
});
