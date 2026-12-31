const paidSignUpFlag = vi.hoisted(() => ({ enabled: false }));
vi.mock("../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	PERMISSION_KEYS,
	PERMISSION_LABELS,
	type PermissionKey,
} from "../../domain/entity/Permission";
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

describe("role detail screen offers every permission of the one definition", () => {
	beforeEach(() => {
		paidSignUpFlag.enabled = false;
	});

	const paidOnlyKeys = [
		"manageContract",
		"exportTenantData",
		"manageIdentityProvider",
		"viewAuditLog",
	];

	it.each(
		PERMISSION_KEYS.map((key) => ({ key, label: PERMISSION_LABELS[key] })),
	)(
		"$key has a label and a checkbox when paid sign-up is enabled",
		async ({ key, label }) => {
			paidSignUpFlag.enabled = true;
			expect(label.length).toBeGreaterThan(0);
			mockRoleApi({
				id: "role-custom",
				name: "Custom",
				fixed: null,
				permissions: [],
			});
			render(
				<SettingsRoleDetailPage tenantSlug="kakuu" roleId="role-custom" />,
			);
			await waitFor(() =>
				expect(
					screen.getByRole("heading", { name: "Custom" }),
				).toBeInTheDocument(),
			);
			expect(screen.getByRole("checkbox", { name: label })).toBeEnabled();
			expect(key).toBeTruthy();
		},
	);

	it("lists exactly the seven foundation permissions when paid sign-up is disabled", async () => {
		mockRoleApi({
			id: "role-custom",
			name: "Custom",
			fixed: null,
			permissions: [],
		});
		render(<SettingsRoleDetailPage tenantSlug="kakuu" roleId="role-custom" />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "Custom" }),
			).toBeInTheDocument(),
		);
		expect(screen.getAllByRole("checkbox")).toHaveLength(
			permissionLabels.length,
		);
		for (const key of paidOnlyKeys) {
			expect(
				screen.queryByRole("checkbox", {
					name: PERMISSION_LABELS[key as PermissionKey],
				}),
			).not.toBeInTheDocument();
		}
	});

	it("keeps the hidden paid permissions of a role when a visible one is saved", async () => {
		mockRoleApi({
			id: "role-custom",
			name: "Custom",
			fixed: null,
			permissions: ["viewMeetingRecords", ...paidOnlyKeys],
		});
		vi.stubGlobal("location", { href: "/login" });
		render(<SettingsRoleDetailPage tenantSlug="kakuu" roleId="role-custom" />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "Custom" }),
			).toBeInTheDocument(),
		);
		fireEvent.click(
			screen.getByRole("checkbox", { name: permissionLabels[0] }),
		);
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(vi.mocked(facilitatorApiClient)).toHaveBeenCalledWith(
				"/roles/role-custom",
				expect.objectContaining({ method: "PUT" }),
			),
		);
		const put = vi
			.mocked(facilitatorApiClient)
			.mock.calls.find(
				([path, init]) =>
					path === "/roles/role-custom" && init?.method === "PUT",
			);
		const saved = JSON.parse(String(put?.[1]?.body));
		expect(saved.permissions).toEqual(expect.arrayContaining(paidOnlyKeys));
		expect(saved.permissions).not.toContain("viewMeetingRecords");
	});
	it("places the save button in the button row directly under the permission list", async () => {
		paidSignUpFlag.enabled = true;
		mockRoleApi({
			id: "role-custom",
			name: "Custom",
			fixed: null,
			permissions: ["viewMeetingRecords"],
		});

		render(<SettingsRoleDetailPage tenantSlug="kakuu" roleId="role-custom" />);

		const save = await screen.findByRole("button", { name: "保存" });
		const row = save.parentElement;
		expect(row).toHaveClass("actions");
		const permissionList = row?.previousElementSibling;
		expect(
			permissionList?.querySelector(
				`input[aria-label="${permissionLabels[0]}"]`,
			),
		).not.toBeNull();
		expect(
			row?.compareDocumentPosition(
				screen.getByRole("heading", { name: "このロールのユーザー" }),
			),
		).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
	});
});
