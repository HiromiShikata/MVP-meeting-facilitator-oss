import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppShellLayout from "./app-shell/adapter/presentation/AppShellLayout";
import FacilitatorDetailPage from "./facilitator-detail";
import FacilitatorsPage from "./facilitators";
import MeetingDetailPage from "./meeting-detail";
import CsvUploadConfirmationDialog from "./settings-organizations/adapter/presentation/CsvUploadConfirmationDialog";
import OrganizationTree from "./settings-organizations/adapter/presentation/OrganizationTree";
import UserListTable from "./settings-users/adapter/presentation/UserListTable";
import RoleListTable from "./settings-roles/adapter/presentation/RoleListTable";
import TenantListTable from "./admin-tenants/adapter/presentation/TenantListTable";
import TenantCreateForm from "./admin-tenants/adapter/presentation/TenantCreateForm";
import TenantDetailForm from "./admin-tenant-detail/adapter/presentation/TenantDetailForm";
import RoleCreateForm from "./settings-roles/adapter/presentation/RoleCreateForm";
import UserInviteDialog from "./settings-users/adapter/presentation/UserInviteDialog";
import LoginForm from "./login/adapter/presentation/LoginForm";
import AccountSummaryCard from "./account/adapter/presentation/AccountSummaryCard";
import TenantSettingsForm from "./settings-tenant/adapter/presentation/TenantSettingsForm";
import UserDetailProfile from "./settings-user-detail/adapter/presentation/UserDetailProfile";
import MeetingDetailPresentation from "./meeting-detail/adapter/presentation/MeetingDetailPresentation";
import HeaderBar from "./app-shell/adapter/presentation/HeaderBar";
import MeetingsPage from "./meetings";
import RolePermissionCheckboxes from "./settings-role-detail/adapter/presentation/RolePermissionCheckboxes";
import SettingsUsersPage from "./settings-users";

import "../style.css";

const facilitator = {
	id: "fac-1",
	name: "ファシリテーションボット",
	purpose: "商談",
	inviteEmail: "sales@facilitator.kakuu.example",
	voice: "marin",
	iconKey: null,
	cameraImageKey: null,
	lines: [
		{
			sceneKey: "selfIntroduction",
			text: "こんにちは",
			reading: null,
		},
	],
	facilitation: {
		opening: "",
		agendaHandOff: "",
		timeKeeping: "",
		closing: "",
		free: "",
	},
	joinCondition: "scheduled",
	joinTiming: "onTime",
	consentCriterion: "both",
};

describe("foundation UI acceptance criteria", () => {
	it("keeps the consent tab label singular", () => {
		render(
			<MeetingDetailPresentation
				meeting={{
					title: "会議",
					startsAt: "2026-12-25T09:00:00Z",
					endsAt: "2026-12-25T10:00:00Z",
					statusLabel: "完了",
					participantCount: 2,
				}}
				minutes={null}
				transcript={[]}
				consents={[]}
				canEditMinutes={false}
				canDelete={false}
				onSave={vi.fn()}
				onDraft={vi.fn()}
				onDelete={vi.fn()}
			/>,
		);
		expect(
			screen.getByRole("tab", { name: "同意", exact: true }),
		).toHaveTextContent("同意");
	});

	it("keeps CSV error details in their own result column", () => {
		render(
			<CsvUploadConfirmationDialog
				importRows={[]}
				errorRows={[
					{ line: 3, message: "組織が存在しません", values: ["営業"] },
				]}
				onCancel={vi.fn()}
				onImport={vi.fn()}
			/>,
		);
		const cells = within(
			screen.getByRole("row", { name: /営業/ }),
		).getAllByRole("cell");
		expect(cells.map((cell) => cell.textContent?.trim())).toEqual([
			"3",
			"営業",
			"エラーの行",
		]);
	});

	it("does not ellipsize the mobile header product and tenant names", () => {
		render(
			<HeaderBar
				productName="Facilitator"
				tenantName="架空商事株式会社"
				userName="青山花子"
				onMenu={vi.fn()}
				navigationOpen={false}
				onLogout={vi.fn()}
			/>,
		);
		const header = screen.getByRole("banner");
		expect(
			getComputedStyle(header.querySelector("strong") as HTMLElement)
				.textOverflow,
		).toBe("clip");
		expect(
			getComputedStyle(header.querySelector(".tenant-name") as HTMLElement)
				.textOverflow,
		).toBe("clip");
	});

	it("shows a plain facilitator value for meetings that do not join", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						meetings: [
							{
								id: "meeting-not-joining",
								title: "会議",
								startsAt: "2026-12-25T09:00:00Z",
								endsAt: "2026-12-25T10:00:00Z",
								status: "notJoining",
								organizationId: "org",
								facilitatorId: "facilitator",
								facilitatorName: "進行役",
								thumbnailUrl: null,
							},
						],
						organizations: [],
						facilitators: [{ id: "facilitator", name: "進行役" }],
						canChangeFacilitator: true,
					}),
				),
			),
		);
		render(<MeetingsPage tenantSlug="kakuu" />);
		await waitFor(() => expect(screen.getByText("進行役")).toBeVisible());
		expect(
			screen.queryByRole("combobox", { name: "ファシリテーター" }),
		).toBeNull();
	});

	it("does not expose the facilitator purpose field on the basic tab", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(new Response(JSON.stringify(facilitator))),
		);
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="basic"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText(facilitator.name)).toBeVisible(),
		);
		expect(screen.queryByLabelText("用途")).toBeNull();
	});

	it("does not put the product name inside the login frame", () => {
		render(
			<LoginForm onSubmit={vi.fn()} errorMessage={null} googleLogin={false} />,
		);
		expect(screen.queryByText("Facilitator", { exact: true })).toBeNull();
	});

	it("does not add a search field to the user list", async () => {
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockImplementation(() =>
					Promise.resolve(
						new Response(
							JSON.stringify({ users: [], organizations: [], roles: [] }),
						),
					),
				),
		);
		render(<SettingsUsersPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByRole("heading", { name: "ユーザー" })).toBeVisible(),
		);
		expect(screen.queryByRole("textbox", { name: "検索" })).toBeNull();
	});

	it("does not nest an extra card in the user detail profile", () => {
		render(
			<UserDetailProfile
				name="青山花子"
				email="aoyama.hanako@platform.example"
				organizationName="架空商事株式会社"
			/>,
		);
		expect(document.querySelector(".ui-card")).toBeNull();
	});

	it("does not render a current-password field or password-change button on the account page", () => {
		render(
			<AccountSummaryCard
				name="青山花子"
				email="aoyama.hanako@platform.example"
				passwordChangeAvailable
				onSave={vi.fn()}
				onPasswordChange={vi.fn()}
				onLogout={vi.fn()}
			/>,
		);
		expect(screen.queryByLabelText("現在のパスワード")).toBeNull();
		expect(
			screen.queryByRole("button", { name: "パスワードを変更" }),
		).toBeNull();
	});

	it("applies the disabled state to role permission checkboxes", () => {
		const testCases = [
			{ props: { disabled: true }, expectedDisabled: true },
			{ props: {}, expectedDisabled: false },
		] as const;

		for (const testCase of testCases) {
			const { unmount } = render(
				<RolePermissionCheckboxes
					permissions={[{ key: "view", label: "会議を見る", checked: true }]}
					{...testCase.props}
					onChange={vi.fn()}
				/>,
			);
			const checkbox = screen.getByRole("checkbox", { name: "会議を見る" });
			if (testCase.expectedDisabled) {
				expect(checkbox).toBeDisabled();
			} else {
				expect(checkbox).not.toBeDisabled();
			}
			unmount();
		}
	});
	it("keeps the mobile navigation drawer closed until the menu button is pressed", () => {
		render(
			<AppShellLayout
				productName="Facilitator"
				tenantName="架空商事株式会社"
				userName="青山花子"
				tenantSlug="kakuu"
				isSuperAdmin={false}
				userHref="/kakuu/settings/users"
				onLogout={vi.fn()}
			>
				<p>コンテンツ</p>
			</AppShellLayout>,
		);
		const menuButton = screen.getByRole("button", { name: "メニュー" });
		expect(menuButton).toHaveAttribute("aria-expanded", "false");
		expect(screen.queryByRole("navigation", { name: "サイドバー" })).toBeNull();
		fireEvent.click(menuButton);
		expect(
			screen.getByRole("navigation", { name: "サイドバー" }),
		).toBeVisible();
	});

	it("shows a short empty state when a meeting has no minutes", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						meeting: {
							title: "議事録のない会議",
							startsAt: "2026-12-25T09:00:00Z",
							endsAt: "2026-12-25T10:00:00Z",
							status: "completedTranscriptOnly",
						},
						recording: null,
						minutes: null,
						transcript: [],
						consents: [],
						canEditMinutes: false,
						canDelete: false,
						participants: [],
					}),
				),
			),
		);
		render(
			<MeetingDetailPage
				tenantSlug="kakuu"
				meetingId="meeting-1"
				tab="minutes"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("議事録はありません")).toBeInTheDocument(),
		);
	});

	it("renders CSV upload confirmation as a modal dialog", () => {
		render(
			<CsvUploadConfirmationDialog
				importRows={[{ line: 2, values: ["営業", ""] }]}
				errorRows={[]}
				onCancel={vi.fn()}
				onImport={vi.fn()}
			/>,
		);
		const dialog = screen.getByRole("dialog");
		expect(dialog).toHaveAttribute("aria-modal", "true");
		expect(dialog).toContainElement(
			screen.getByRole("heading", { name: "CSV のアップロード確認" }),
		);
	});

	it("keeps the four administrative tables on the shared table treatment", () => {
		render(
			<div>
				<UserListTable
					rows={[
						{
							id: "user-a",
							name: "青山花子",
							email: "aoyama.hanako@kakuu.example",
							organizationName: "本社",
							roleNames: ["Owner"],
							status: "active",
						},
					]}
					onSelect={vi.fn()}
				/>
				<OrganizationTree
					rows={[{ id: "org-a", name: "本社", memberCount: 1, depth: 0 }]}
				/>
				<RoleListTable
					roles={[{ id: "owner", name: "Owner" }]}
					tenantSlug="kakuu"
				/>
				<TenantListTable
					tenants={[
						{
							slug: "kakuu",
							companyName: "架空商事株式会社",
							status: "active",
						},
					]}
					onSelect={vi.fn()}
				/>
			</div>,
		);
		const tables = screen.getAllByRole("table");
		expect(tables).toHaveLength(4);
		for (const table of tables) {
			expect(table).toHaveClass("ui-table");
		}
	});

	it("stacks labels above inputs in mobile-facing dialogs", () => {
		render(
			<div>
				<TenantCreateForm onSubmit={vi.fn()} />
				<TenantDetailForm
					companyName="架空商事株式会社"
					slug="kakuu"
					ownerName="青山花子"
					onSubmit={vi.fn()}
					onStop={vi.fn()}
				/>
				<RoleCreateForm onSubmit={vi.fn()} />
				<UserInviteDialog
					roles={[{ id: "owner", name: "Owner" }]}
					organizations={[{ id: "root", name: "架空商事株式会社" }]}
					onSubmit={vi.fn()}
					onCancel={vi.fn()}
				/>
			</div>,
		);
		for (const input of screen.getAllByRole<HTMLInputElement>("textbox")) {
			const label = input.labels?.[0];
			if (label === undefined) throw new Error(`${input.name} has no label`);
			if (label.contains(input)) {
				expect(label).toHaveStyle({ display: "grid" });
				continue;
			}
			expect(input.closest(".form-stack")).not.toBeNull();
			expect(label.nextElementSibling).toBe(input);
		}
	});

	it("keeps login and account fields single-line and avoids a duplicate organization label", () => {
		render(
			<div>
				<LoginForm onSubmit={vi.fn()} errorMessage={null} googleLogin={false} />
				<AccountSummaryCard
					name="青山花子"
					email="aoyama.hanako@platform.example"
					passwordChangeAvailable
					onSave={vi.fn()}
					onPasswordChange={vi.fn()}
					onLogout={vi.fn()}
				/>
			</div>,
		);
		const loginForm = screen.getByRole("form", { name: "ログイン" });
		expect(within(loginForm).getByLabelText("メール")).toHaveAttribute(
			"type",
			"email",
		);
		expect(within(loginForm).getByLabelText("パスワード")).toHaveAttribute(
			"type",
			"password",
		);
		expect(screen.queryByText("架空商事株式会社")).toBeNull();
	});

	it("puts the commerce facilitator first", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						facilitators: [
							{
								...facilitator,
								id: "fac-2",
								name: "タイムキーパー",
								purpose: "タイムキーピング",
							},
							facilitator,
						],
					}),
				),
			),
		);
		render(<FacilitatorsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getAllByRole("link")[0]).toHaveTextContent(
				"ファシリテーションボット",
			),
		);
	});

	it("keeps facilitator tabs and voice errors in the same compact row", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn((input: RequestInfo | URL) =>
				Promise.resolve(
					String(input).includes("voice-preview")
						? new Response("failed", { status: 502 })
						: new Response(JSON.stringify(facilitator)),
				),
			),
		);
		vi.stubGlobal(
			"RTCPeerConnection",
			class {
				addTransceiver() {}
				async createOffer() {
					return { type: "offer", sdp: "offer-sdp" };
				}
				async setLocalDescription() {}
				localDescription = { sdp: "offer-sdp" };
			},
		);
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="lines"
			/>,
		);
		await waitFor(() => expect(screen.getByText("話す文")).toBeInTheDocument());
		for (const label of ["基本", "話す文", "進行", "入る会議"]) {
			expect(screen.getByRole("tab", { name: label })).toBeVisible();
		}
		fireEvent.click(screen.getByRole("button", { name: /試聴/ }));
		await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
		const alert = screen.getByRole("alert");
		expect(alert.parentElement).toHaveStyle({ display: "flex" });
	});

	it("V1 renders every detail-tab label as visible text", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						meeting: {
							title: "会議",
							startsAt: "2026-12-25T09:00:00Z",
							endsAt: "2026-12-25T10:00:00Z",
							status: "completedTranscriptOnly",
						},
						recording: null,
						minutes: null,
						transcript: [],
						consents: [],
						canEditMinutes: false,
						canDelete: false,
						participants: [],
					}),
				),
			),
		);
		render(
			<MeetingDetailPage
				tenantSlug="kakuu"
				meetingId="meeting-1"
				tab="minutes"
			/>,
		);
		await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(3));
		for (const tab of screen.getAllByRole("tab")) {
			expect(tab.textContent?.trim()).toBe(tab.getAttribute("aria-label"));
			expect(tab).toBeVisible();
		}
		cleanup();
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(new Response(JSON.stringify(facilitator))),
		);
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="basic"
			/>,
		);
		await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(4));
		for (const tab of screen.getAllByRole("tab")) {
			expect(tab.textContent?.trim()).not.toBe("");
			expect(tab).toBeVisible();
		}
	});

	it("V2 keeps the desktop account menu at the header edge", () => {
		render(
			<AppShellLayout
				productName="Facilitator"
				tenantName="架空商事株式会社"
				userName="青山花子"
				tenantSlug="kakuu"
				isSuperAdmin={false}
				userHref="/kakuu/settings/users"
				onLogout={vi.fn()}
			>
				<p>コンテンツ</p>
			</AppShellLayout>,
		);
		const accountMenu = document.querySelector(".header-bar .account-menu");
		expect(accountMenu).not.toBeNull();
		expect(getComputedStyle(accountMenu as HTMLElement).marginLeft).toBe(
			"auto",
		);
	});

	it("V3 renders CSV confirmation in a fixed dialog and keeps result labels on one line", () => {
		render(
			<CsvUploadConfirmationDialog
				importRows={[{ line: 2, values: ["営業", "架空商事株式会社"] }]}
				errorRows={[]}
				onCancel={vi.fn()}
				onImport={vi.fn()}
			/>,
		);
		const dialog = screen.getByRole("dialog");
		expect(dialog).toHaveClass("ui-dialog");
		expect(getComputedStyle(dialog).position).toBe("fixed");
		const result = screen.getByText("取り込む行", { exact: true });
		expect(getComputedStyle(result).whiteSpace).toBe("nowrap");
	});

	it("V4 keeps voice-preview failure text in one horizontal line", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn((input: RequestInfo | URL) =>
				Promise.resolve(
					String(input).includes("voice-preview")
						? new Response("failed", { status: 502 })
						: new Response(JSON.stringify(facilitator)),
				),
			),
		);
		vi.stubGlobal(
			"RTCPeerConnection",
			class {
				addTransceiver() {}
				async createOffer() {
					return { type: "offer", sdp: "offer-sdp" };
				}
				async setLocalDescription() {}
				localDescription = { sdp: "offer-sdp" };
			},
		);
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="lines"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByRole("button", { name: /試聴/ })).toBeVisible(),
		);
		fireEvent.click(screen.getByRole("button", { name: /試聴/ }));
		await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
		expect(getComputedStyle(screen.getByRole("alert")).whiteSpace).toBe(
			"nowrap",
		);
	});

	it("V5 separates meeting metadata and leaves an explicit minutes empty state", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						meeting: {
							title: "議事録のない会議",
							startsAt: "2026-12-25T09:00:00Z",
							endsAt: "2026-12-25T10:00:00Z",
							status: "completedTranscriptOnly",
						},
						recording: null,
						minutes: null,
						transcript: [],
						consents: [],
						canEditMinutes: false,
						canDelete: false,
						participants: [],
					}),
				),
			),
		);
		render(
			<MeetingDetailPage
				tenantSlug="kakuu"
				meetingId="meeting-1"
				tab="minutes"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("議事録はありません")).toBeVisible(),
		);
		const metadata = screen.getByRole("main").querySelector(":scope > p");
		expect(metadata).not.toBeNull();
		expect(metadata?.querySelectorAll("span")).toHaveLength(2);
	});

	it("V6 renders an organization tree marker for the root row", () => {
		render(
			<OrganizationTree
				rows={[
					{ id: "root", name: "架空商事株式会社", memberCount: 2, depth: 0 },
				]}
			/>,
		);
		expect(
			screen.getByRole("row", { name: /架空商事株式会社/ }),
		).toHaveTextContent(/[├└]/);
	});

	it("V7 shows facilitator icons in the mobile cards", async () => {
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(
					new Response(JSON.stringify({ facilitators: [facilitator] })),
				),
		);
		render(<FacilitatorsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(
				screen.getByRole("link", { name: facilitator.name }),
			).toBeVisible(),
		);
		expect(
			document.querySelector(
				".facilitator-card img, .facilitator-card [aria-label='アイコン']",
			),
		).not.toBeNull();
	});

	it("V8 stacks tenant and user detail controls and keeps progression controls wide", async () => {
		render(
			<div>
				<TenantSettingsForm
					companyName="架空商事株式会社"
					retentionDays={30}
					onSubmit={vi.fn()}
				/>
				<AccountSummaryCard
					name="青山花子"
					email="aoyama.hanako@platform.example"
					passwordChangeAvailable
					onSave={vi.fn()}
				/>
				<UserDetailProfile
					name="青山花子"
					email="aoyama.hanako@platform.example"
					organizationName="架空商事株式会社"
				/>
			</div>,
		);
		for (const label of screen
			.getAllByRole("textbox")
			.map((input) => input.closest("label"))) {
			expect(label).not.toBeNull();
			expect(getComputedStyle(label as HTMLElement).display).toBe("grid");
		}
		expect(screen.getAllByLabelText("メール")[0]).toHaveValue(
			"aoyama.hanako@platform.example",
		);
		expect(screen.getByLabelText("所属組織")).toHaveValue("架空商事株式会社");
	});

	it("V9 keeps the login separator without an extra heading", () => {
		render(<LoginForm onSubmit={vi.fn()} errorMessage={null} googleLogin />);
		expect(screen.getByText("または", { exact: true })).toBeVisible();
		expect(screen.getAllByRole("heading")).toHaveLength(1);
	});

	it("V9 renders meeting progression fields as visible inputs", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(new Response(JSON.stringify(facilitator))),
		);
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="meetings"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("入る会議の条件")).toBeVisible(),
		);
		expect(screen.queryAllByRole("combobox")).toHaveLength(0);
	});
});
