import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SettingsRolesPage from "./index";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import {
	AuthConfigContext,
	paidSignUpOnAuthConfig,
} from "../../components/ui/paidSignUpFlag";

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

	const superAdminRole = () =>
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

	it("shows all eleven permissions for SuperAdmin when the paid sign-up flag is on", async () => {
		superAdminRole();
		render(
			<AuthConfigContext.Provider value={paidSignUpOnAuthConfig}>
				<SettingsRolesPage tenantSlug="kakuu" />
			</AuthConfigContext.Provider>,
		);
		await waitFor(() =>
			expect(screen.getByText("SuperAdmin")).toBeInTheDocument(),
		);
		expect(screen.getByText("11")).toBeInTheDocument();
	});

	it("shows the seven permissions the base shows for SuperAdmin when the flag is off", async () => {
		superAdminRole();
		render(<SettingsRolesPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByText("SuperAdmin")).toBeInTheDocument(),
		);
		expect(screen.getByText("7")).toBeInTheDocument();
		expect(screen.queryByText("11")).toBeNull();
	});
});
