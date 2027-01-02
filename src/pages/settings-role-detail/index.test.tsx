import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import SettingsRoleDetailPage from "./index";

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: vi.fn(),
}));

const permissionKeys = [
	"viewMeetingRecords",
	"editMinutes",
	"deleteMeetingRecords",
	"manageFacilitators",
	"manageOrganizationsAndUsers",
	"manageRoles",
	"manageTenantSettings",
];

const permissionLabels = [
	"会議の記録を見る",
	"議事録を直して確定する",
	"会議の記録を削除する",
	"ファシリテーターを管理する",
	"組織とユーザーを管理する",
	"ロールを管理する",
	"テナントの設定を変える",
];

function mockRoleApi(role: {
	id: string;
	name: string;
	fixed: string | null;
	permissions: string[];
}) {
	vi.mocked(facilitatorApiClient).mockImplementation(async (path) => {
		if (path === "/roles") return { roles: [role], users: [] };
		if (path === `/roles/${role.id}`) return { role, users: [] };
		return {};
	});
}

describe("role detail screen contract", () => {
	it("shows every Owner permission as checked and disabled without save", async () => {
		const ownerRole = {
			id: "role-owner",
			name: "Owner",
			fixed: "owner",
			permissions: permissionKeys,
		};
		mockRoleApi(ownerRole);

		render(<SettingsRoleDetailPage tenantSlug="kakuu" roleId="role-owner" />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "Owner" }),
			).toBeInTheDocument(),
		);
		const checkboxes = permissionLabels.map((label) =>
			screen.getByRole("checkbox", { name: label }),
		);
		for (const checkbox of checkboxes) {
			expect(checkbox).toBeChecked();
			expect(checkbox).toBeDisabled();
		}
		expect(
			screen.queryByRole("button", { name: "保存" }),
		).not.toBeInTheDocument();
	});

	it("keeps custom roles editable and saves changed permissions", async () => {
		const customRole = {
			id: "role-custom",
			name: "Custom",
			fixed: null,
			permissions: [],
		};
		mockRoleApi(customRole);
		vi.stubGlobal("location", { href: "/login" });

		render(<SettingsRoleDetailPage tenantSlug="kakuu" roleId="role-custom" />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "Custom" }),
			).toBeInTheDocument(),
		);
		const permissionCheckbox = screen.getByRole("checkbox", {
			name: permissionLabels[0],
		});
		expect(permissionCheckbox).toBeEnabled();
		fireEvent.click(permissionCheckbox);
		expect(permissionCheckbox).toBeChecked();

		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(vi.mocked(facilitatorApiClient)).toHaveBeenCalledWith(
				"/roles/role-custom",
				expect.objectContaining({ method: "PUT" }),
			),
		);
	});
});
