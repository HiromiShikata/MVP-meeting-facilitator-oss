import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import MeetingDetailPage from "./meeting-detail";
import FacilitatorDetailPage from "./facilitator-detail";
import SettingsUsersPage from "./settings-users";
import SettingsUserDetailPage from "./settings-user-detail";
import AdminTenantsPage from "./admin-tenants";
import AdminTenantDetailPage from "./admin-tenant-detail";
import InvitationAcceptPage from "./invitation-accept";
import HeaderBar from "./app-shell/adapter/presentation/HeaderBar";
import "../style.css";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));

vi.mock("../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: api,
}));

const facilitator = {
	id: "fac-1",
	name: "ファシリテーションボット",
	purpose: "商談",
	inviteEmail: "sales@facilitator.kakuu.example",
	voice: "marin",
	iconUrl: null,
	cameraImageUrl: null,
	lines: [{ sceneKey: "selfIntroduction", text: "こんにちは", reading: null }],
	facilitation: {
		opening: "開始",
		agendaHandOff: "議題",
		timeKeeping: "時間",
		closing: "終了",
		free: "自由",
	},
	joinCondition: "scheduled",
	joinTiming: "onTime",
	consentCriterion: "oneExternalParticipant",
};

describe("foundation acceptance regressions", () => {
	it("resynchronizes minutes after drafting before an edit can save", async () => {
		api.mockImplementation((path: string, init?: RequestInit) => {
			if (path === "/meetings/meeting-1/minutes/draft")
				return Promise.resolve({
					minutes: {
						version: 1,
						state: "draft",
						content: { summary: "生成された下書き" },
					},
				});
			if (init?.method === "PUT") return Promise.resolve({});
			return Promise.resolve({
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
				canEditMinutes: true,
				canDelete: false,
			});
		});
		render(
			<MeetingDetailPage
				tenantSlug="kakuu"
				meetingId="meeting-1"
				tab="minutes"
			/>,
		);
		await waitFor(() =>
			expect(screen.getByText("下書きを作る")).toBeInTheDocument(),
		);
		fireEvent.click(screen.getByText("下書きを作る"));
		fireEvent.click(screen.getByText("編集"));
		await waitFor(() =>
			expect(screen.getByLabelText("要約")).toHaveValue("生成された下書き"),
		);
	});

	it("saves spoken-line reading edits rather than retaining the placeholder", async () => {
		api.mockResolvedValue(facilitator);
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="lines"
			/>,
		);
		await waitFor(() => expect(screen.getByText("話す文")).toBeInTheDocument());
		fireEvent.change(screen.getByLabelText("読みの指定"), {
			target: { value: "議事録 → ぎじろく" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(api).toHaveBeenCalledWith(
				expect.stringContaining("/facilitators/fac-1"),
				expect.objectContaining({
					method: "PUT",
					body: expect.stringContaining("議事録"),
				}),
			),
		);
	});

	it("shows the invitation link returned by user CSV import", async () => {
		api.mockImplementation((path: string, init?: RequestInit) => {
			if (init?.method === "POST")
				return Promise.resolve({ invitationTokens: ["returned-token"] });
			if (path === "/organizations")
				return Promise.resolve({
					organizations: [{ id: "org-1", name: "架空商事株式会社" }],
				});
			if (path === "/roles") return Promise.resolve({ roles: [] });
			return Promise.resolve({ users: [] });
		});
		render(<SettingsUsersPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "ユーザー" }),
			).toBeInTheDocument(),
		);
		fireEvent.change(document.querySelector("#user-csv") as HTMLInputElement, {
			target: {
				files: [
					new File(
						[
							"氏名,メール,所属の組織名\n青山花子,a@example.com,架空商事株式会社",
						],
						"users.csv",
						{ type: "text/csv" },
					),
				],
			},
		});
		await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
		fireEvent.click(screen.getByRole("button", { name: "取り込む" }));
		await waitFor(() =>
			expect(screen.getByLabelText("招待リンク")).toHaveValue(
				"/invitations/returned-token",
			),
		);
	});

	it("renders every selected viewable organization and sends user suspension", async () => {
		api.mockImplementation((path: string, init?: RequestInit) => {
			if (init?.method === "PUT") return Promise.resolve({});
			if (path === "/organizations")
				return Promise.resolve({
					organizations: [
						{ id: "org-1", name: "営業" },
						{ id: "org-2", name: "開発" },
					],
				});
			if (path === "/roles") return Promise.resolve({ roles: [] });
			return Promise.resolve({
				user: {
					name: "青山花子",
					email: "a@example.com",
					organizations: [
						{ id: "org-1", name: "営業" },
						{ id: "org-2", name: "開発" },
					],
					grants: [
						{
							roleId: "role",
							roleName: "Viewer",
							organizations: [
								{ organizationId: "org-1", includeChildren: false },
								{ organizationId: "org-2", includeChildren: false },
							],
							includeChildren: false,
						},
					],
				},
			});
		});
		render(<SettingsUserDetailPage tenantSlug="kakuu" userId="user-1" />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "ユーザー詳細" }),
			).toBeInTheDocument(),
		);
		expect(screen.getByLabelText("所属組織")).toHaveValue("営業 / 開発");
		expect(
			screen.getByRole("cell", { name: "営業 / 開発" }),
		).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "利用を停止" }));
		await waitFor(() =>
			expect(api).toHaveBeenCalledWith(
				"/users/user-1/status",
				expect.objectContaining({
					method: "PUT",
					body: JSON.stringify({ status: "suspended" }),
				}),
			),
		);
	});

	it("sends tenant owner fields and displays every owner", async () => {
		api.mockImplementation((path: string, init?: RequestInit) => {
			if (path === "/admin/tenants") return Promise.resolve({ tenants: [] });
			if (path === "/admin/tenants/acme")
				return Promise.resolve({
					companyName: "架空商事株式会社",
					slug: "acme",
					owners: [{ name: "青山花子" }, { name: "白石美咲" }],
				});
			if (init?.method === "POST")
				return Promise.resolve({ slug: "new", companyName: "新会社" });
			return Promise.resolve({});
		});
		render(<AdminTenantsPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "テナント一覧" }),
			).toBeInTheDocument(),
		);
		fireEvent.click(screen.getByRole("button", { name: "テナントを追加" }));
		fireEvent.change(screen.getByRole("textbox", { name: "Owner の氏名" }), {
			target: { value: "青山花子" },
		});
		fireEvent.change(screen.getByRole("textbox", { name: "Owner のメール" }), {
			target: { value: "owner@example.com" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(api).toHaveBeenCalledWith(
				"/admin/tenants",
				expect.objectContaining({
					body: expect.stringContaining("ownerEmail"),
				}),
			),
		);
		cleanup();
		render(<AdminTenantDetailPage tenantSlug="kakuu" slug="acme" />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "テナント詳細" }),
			).toBeInTheDocument(),
		);
		await waitFor(() =>
			expect(screen.getAllByText("青山花子", { exact: true })).toHaveLength(1),
		);
		await waitFor(() =>
			expect(screen.getAllByText("白石美咲", { exact: true })).toHaveLength(1),
		);
	});

	it("reports invitation acceptance failure without navigating away", async () => {
		api.mockImplementation((_path: string, init?: RequestInit) =>
			init?.method === "POST"
				? Promise.resolve({ error: "招待を受け入れられません" })
				: Promise.resolve({ name: "青山花子" }),
		);
		render(<InvitationAcceptPage token="invalid-token" />);
		await waitFor(() =>
			expect(screen.getByText("青山花子")).toBeInTheDocument(),
		);
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(screen.getByRole("alert")).toHaveTextContent(
				"招待を受け入れられません",
			),
		);
	});

	it("uses the approved primary colour and header menu treatment", () => {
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
		expect(
			getComputedStyle(screen.getByRole("button", { name: "ユーザー" }))
				.backgroundColor,
		).toBe("rgb(27, 42, 65)");
		expect(
			getComputedStyle(screen.getByRole("button", { name: "ユーザー" })).color,
		).toBe("rgb(255, 255, 255)");
	});
});
