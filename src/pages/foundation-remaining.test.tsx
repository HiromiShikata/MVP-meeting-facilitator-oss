import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AccountSummaryCard from "./account/adapter/presentation/AccountSummaryCard";
import FacilitatorDetailPage from "./facilitator-detail";
import FacilitatorsPage from "./facilitators";
import HeaderBar from "./app-shell/adapter/presentation/HeaderBar";
import MeetingDetailPresentation from "./meeting-detail/adapter/presentation/MeetingDetailPresentation";
import OrganizationTree from "./settings-organizations/adapter/presentation/OrganizationTree";
import RoleListTable from "./settings-roles/adapter/presentation/RoleListTable";
import SettingsRolesPage from "./settings-roles";
import TenantDetailForm from "./admin-tenant-detail/adapter/presentation/TenantDetailForm";
import AdminTenantsPage from "./admin-tenants";
import TenantListTable from "./admin-tenants/adapter/presentation/TenantListTable";
import UserListTable from "./settings-users/adapter/presentation/UserListTable";
import UserDetailGrantsTable from "./settings-user-detail/adapter/presentation/UserDetailGrantsTable";

const facilitator = {
	id: "fac-1",
	name: "ファシリテーションボット",
	purpose: "商談",
	inviteEmail: "sales@facilitator.kakuu.example",
	voice: "marin",
	iconKey: null,
	cameraImageKey: null,
	lines: [
		{ sceneKey: "selfIntroduction", text: "こんにちは", reading: null },
		{ sceneKey: "consentBoth", text: "許可をお願いします", reading: null },
	],
	facilitation: {
		opening: "",
		agendaHandOff: "",
		timeKeeping: "",
		closing: "",
		free: "",
	},
	joinCondition: "always",
	joinTiming: "atStart",
	consentCriterion: "oneExternalParticipant",
};

describe("remaining approved-screen contracts", () => {
	it("renders one consent judgement instead of repeating 同意", () => {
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
				consents={[
					{
						askedAt: "2026-12-25T09:00:00Z",
						askedText: "録画の許可",
						answerText: "同意",
						judgement: "granted",
						speakerName: "参加者",
					},
				]}
				canEditMinutes={false}
				canDelete={false}
				onSave={vi.fn()}
				onDraft={vi.fn()}
				onDelete={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("tab", { name: "同意" }));
		const consentRow = within(screen.getByRole("main")).getByRole("row", {
			name: /録画の許可 同意/,
		});
		expect(
			within(consentRow).getByRole("cell", { name: "録画の許可" }),
		).toBeVisible();
		expect(
			within(consentRow).getByRole("cell", { name: /同意/ }),
		).toBeVisible();
	});

	it("keeps the preview failure inside the PC preview row", async () => {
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
					return { type: "offer", sdp: "offer" };
				}
				async setLocalDescription() {}
				localDescription = { sdp: "offer" };
			},
		);
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="lines"
			/>,
		);
		await waitFor(() => expect(screen.getByText("話す文")).toBeVisible());
		fireEvent.click(screen.getAllByRole("button", { name: /試聴/ })[0]);
		await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
		expect(screen.getByRole("alert")).toHaveStyle({
			whiteSpace: "normal",
			overflowWrap: "anywhere",
		});
	});

	it("does not truncate either mobile header name and does not make the user name a button", () => {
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
		expect(
			screen.getByText("青山花子", { exact: false }).closest("button"),
		).toBeNull();
	});

	it("uses the designed join-meetings explanations", async () => {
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
			expect(screen.getByLabelText("入る会議の条件")).toBeVisible(),
		);
		expect(screen.getByLabelText("入る会議の条件")).toHaveValue(
			"このアドレスがカレンダーの招待に入っている会議",
		);
		expect(screen.getByLabelText("入る時刻")).toHaveValue(
			"開始時刻ちょうど。主催者が入るまで待つ",
		);
		expect(screen.getByLabelText("同意の基準")).toHaveValue(
			"社外の参加者のうち1人が許可し、誰も断らない",
		);
	});

	it("starts facilitation fields with the approved text and an empty free instruction", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(new Response(JSON.stringify(facilitator))),
		);
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="facilitation"
			/>,
		);
		await waitFor(() => expect(screen.getByText("自由な指示")).toBeVisible());
		expect(screen.getByLabelText("最初の挨拶と進め方の確認")).toHaveValue(
			"名乗り、録画と文字起こしの許可を伺い、本日の目的と進め方を確認する",
		);
		expect(screen.getByLabelText("議題の区切りと渡し方")).toHaveValue(
			"相手の課題を伺い終えたら「では弊社からご提案させてください」と担当者に渡す",
		);
		expect(screen.getByLabelText("自由な指示")).toHaveValue("");
	});

	it("renders a reading override for every spoken line", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(new Response(JSON.stringify(facilitator))),
		);
		render(
			<FacilitatorDetailPage
				tenantSlug="kakuu"
				facilitatorId="fac-1"
				tab="lines"
			/>,
		);
		await waitFor(() => expect(screen.getByText("話す文")).toBeVisible());
		expect(screen.getAllByLabelText("読みの指定")).toHaveLength(
			facilitator.lines.length,
		);
		expect(
			screen
				.getAllByLabelText("読みの指定")
				.map((field) => (field as HTMLInputElement).value),
		).toEqual(["架空商事 → かくうしょうじ", "架空商事 → かくうしょうじ"]);
	});

	it("shows the minutes action set and places it beside the draft heading", () => {
		render(
			<MeetingDetailPresentation
				meeting={{
					title: "会議",
					startsAt: "2026-12-25T09:00:00Z",
					endsAt: "2026-12-25T10:00:00Z",
					statusLabel: "完了",
					participantCount: 2,
				}}
				minutes={{
					version: 1,
					state: "draft",
					content: {
						summary: ["要約"],
						decisions: [],
						openItems: [],
						nextActions: [],
					},
				}}
				transcript={[]}
				consents={[]}
				canEditMinutes={true}
				canDelete={false}
				onSave={vi.fn()}
				onDraft={vi.fn()}
				onDelete={vi.fn()}
			/>,
		);
		expect(screen.getByRole("button", { name: "編集" })).toBeVisible();
		expect(screen.getByRole("button", { name: "確定" })).toBeVisible();
		expect(
			screen.getByRole("heading", { name: "第1版・下書き" }).parentElement,
		).toContainElement(screen.getByRole("button", { name: "編集" }));
	});

	it("keeps an icon, its label, and its change control in one horizontal group", async () => {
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
		await waitFor(() => expect(screen.getByText("アイコン")).toBeVisible());
		expect(
			getComputedStyle(
				document.querySelector(".image-upload-row") as HTMLElement,
			).display,
		).toBe("flex");
		expect(
			document
				.querySelector(".image-upload-row")
				?.querySelector(".image-preview"),
		).toBeVisible();
		expect(
			document
				.querySelector(".image-upload-row")
				?.querySelector(".image-upload-label"),
		).toBeVisible();
	});

	it("orders facilitator rows as 商談, ディスカッション, then ブレインストーミング", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						facilitators: [
							{
								id: "brain",
								name: "ブレスト",
								purpose: "ブレインストーミング",
								inviteEmail: "b@example.com",
								joinedMeetingCount: 0,
								iconUrl: null,
							},
							{
								id: "time",
								name: "タイム",
								purpose: "ディスカッションのタイムキーピング",
								inviteEmail: "t@example.com",
								joinedMeetingCount: 0,
								iconUrl: null,
							},
							{
								id: "sales",
								name: "商談",
								purpose: "商談",
								inviteEmail: "s@example.com",
								joinedMeetingCount: 0,
								iconUrl: null,
							},
						],
					}),
				),
			),
		);
		render(<FacilitatorsPage tenantSlug="kakuu" />);
		await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(3));
		const names = screen.getAllByRole("link").map((link) => link.textContent);
		expect(names).toEqual(["商談", "タイム", "ブレスト"]);
	});

	it("orders the fixed roles as Owner then SuperAdmin", () => {
		render(
			<RoleListTable
				roles={[
					{
						id: "super-admin",
						name: "SuperAdmin",
						permissionCount: 7,
						memberCount: 1,
					},
					{ id: "owner", name: "Owner", permissionCount: 7, memberCount: 1 },
				]}
				tenantSlug="kakuu"
			/>,
		);
		expect(
			within(screen.getByRole("table"))
				.getAllByRole("link")
				.map((link) => link.textContent),
		).toEqual(["Owner", "SuperAdmin"]);
	});

	it("adds controls to the role and tenant list headings", async () => {
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockImplementation(() =>
					Promise.resolve(
						new Response(JSON.stringify({ roles: [], tenants: [] })),
					),
				),
		);
		render(
			<>
				<SettingsRolesPage tenantSlug="kakuu" />
				<AdminTenantsPage tenantSlug="admin" />
			</>,
		);
		expect(screen.getByRole("button", { name: "ロールを追加" })).toBeVisible();
		expect(
			screen.getByRole("button", { name: "テナントを追加" }),
		).toBeVisible();
	});

	it("uses the design order for tenant detail fields", () => {
		render(
			<TenantDetailForm
				companyName="架空商事株式会社"
				slug="kakuu"
				ownerName="青山花子"
				onSubmit={vi.fn()}
				onStop={vi.fn()}
			/>,
		);
		expect(
			screen.getAllByRole("textbox").map((field) => field.getAttribute("name")),
		).toEqual(["companyName", "slug", "ownerName"]);
	});

	it("uses the design organization hierarchy symbol", () => {
		render(
			<OrganizationTree
				rows={[
					{ id: "root", name: "架空商事株式会社", memberCount: 1, depth: 0 },
				]}
			/>,
		);
		expect(screen.getByText("└ 架空商事株式会社")).toBeVisible();
	});

	it("keeps mobile administrative lists as label/value rows", () => {
		render(
			<div>
				<OrganizationTree
					rows={[{ id: "org", name: "営業", memberCount: 2, depth: 0 }]}
				/>
				<UserListTable
					rows={[
						{
							id: "u",
							name: "青山花子",
							email: "s@example.com",
							organizationName: "営業",
							roleNames: ["Owner"],
							status: "active",
						},
					]}
					onSelect={vi.fn()}
				/>
				<RoleListTable
					roles={[
						{ id: "r", name: "Owner", permissionCount: 1, memberCount: 1 },
					]}
					tenantSlug="x"
				/>
				<TenantListTable
					tenants={[
						{ slug: "x", companyName: "架空商事株式会社", status: "active" },
					]}
					onSelect={vi.fn()}
				/>
				<UserDetailGrantsTable
					grants={[
						{
							roleName: "Owner",
							organizationName: "営業",
							includeChildren: true,
						},
					]}
				/>
			</div>,
		);
		const cells = screen
			.getAllByRole("table")
			.flatMap((table) =>
				Array.from(
					table.querySelectorAll<HTMLTableCellElement>("td[data-label]"),
				),
			);
		expect(cells.map((cell) => cell.dataset.label)).toEqual([
			"組織",
			"所属人数",
			"氏名",
			"メール",
			"所属",
			"ロール",
			"状態",
			"ロール",
			"権限の数",
			"人数",
			"会社名",
			"英字名",
			"状態",
			"ロール",
			"見られる組織",
			"配下を含む",
		]);
		expect(
			document.querySelector(".mobile-cell-label"),
		).not.toBeInTheDocument();
	});

	it("hides the current-password field until a new password is entered", () => {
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
	});

	it("saves both password values through 保存", () => {
		const onPasswordChange = vi.fn();
		render(
			<AccountSummaryCard
				name="青山花子"
				email="aoyama.hanako@platform.example"
				passwordChangeAvailable
				onSave={vi.fn()}
				onPasswordChange={onPasswordChange}
				onLogout={vi.fn()}
			/>,
		);
		fireEvent.change(screen.getByLabelText("パスワードの変更"), {
			target: { value: "new-password" },
		});
		fireEvent.change(screen.getByLabelText("現在のパスワード"), {
			target: { value: "current-password" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		expect(onPasswordChange).toHaveBeenCalledWith({
			currentPassword: "current-password",
			password: "new-password",
		});
	});
});
