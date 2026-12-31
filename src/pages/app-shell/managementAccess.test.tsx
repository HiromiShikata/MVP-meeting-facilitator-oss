import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "./index";

const managementPermissions = [
	"viewMeetingRecords",
	"manageOrganizationsAndUsers",
	"inviteAndManageUsers",
	"manageOrganizations",
	"manageRoles",
	"manageTenantSettings",
];
const viewerPermissions = ["viewMeetingRecords"];

const organization = { id: "organization-1", name: "本社", parentId: null };
const role = {
	id: "role-1",
	name: "閲覧",
	permissions: ["viewMeetingRecords"],
	fixed: null,
};
const user = {
	id: "user-1",
	name: "白石健",
	email: "member@example.com",
	organizationId: organization.id,
	organizations: [organization],
	roleNames: [role.name],
	status: "active",
	grants: [],
};
const meeting = {
	id: "meeting-1",
	title: "週次の打ち合わせ",
	startsAt: "2026-12-01T01:00:00.000Z",
	endsAt: "2026-12-01T02:00:00.000Z",
	status: "scheduled",
	facilitatorId: null,
	facilitatorName: null,
	thumbnailUrl: null,
};
const facilitator = {
	id: "facilitator-1",
	name: "進行役",
	purpose: "商談",
	inviteEmail: "facilitator@example.com",
	isDefault: true,
	iconUrl: null,
};

let requestedPaths: string[] = [];

const answerOf = (path: string, permissions: string[], paid: boolean) => {
	const refused = (permission: string) =>
		permissions.includes(permission)
			? null
			: { status: 403, body: { error: { code: "forbidden" } } };
	const found = (body: unknown) => ({ status: 200, body });
	if (path === "/me")
		return found({
			name: "青山花子",
			email: "viewer@example.com",
			tenantName: "架空商事株式会社",
			tenantSlug: "kakuu",
			isSuperAdmin: false,
			permissions,
			...(paid ? { paidSignUpEnabled: true, tenantAccessStop: null } : {}),
		});
	if (path === "/auth/config")
		return found({ googleLogin: false, paidSignUpEnabled: paid });
	if (path === "/organizations")
		return (
			refused("inviteAndManageUsers") ??
			found({ organizations: [organization] })
		);
	if (path === "/users")
		return refused("inviteAndManageUsers") ?? found({ users: [user] });
	if (path === "/users/user-1")
		return refused("inviteAndManageUsers") ?? found({ user });
	if (path === "/roles")
		return refused("manageRoles") ?? found({ roles: [role] });
	if (path === "/roles/role-1")
		return refused("manageRoles") ?? found({ role, users: [] });
	if (path === "/tenant")
		return found({ companyName: "架空商事株式会社", retentionDays: 90 });
	if (path === "/meetings")
		return found({
			meetings: [meeting],
			organizations: [],
			facilitators: [],
			canChangeFacilitator: false,
		});
	if (path === "/facilitators") return found({ facilitators: [facilitator] });
	throw new Error(`unexpectedRequest:${path}`);
};

const signIn = (permissions: string[], paid: boolean) => {
	requestedPaths = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: RequestInfo | URL) => {
			const path =
				String(input)
					.replace(/^\/api/, "")
					.split("?")[0] ?? "";
			requestedPaths.push(path);
			const { status, body } = answerOf(path, permissions, paid);
			return new Response(JSON.stringify(body), {
				status,
				headers: { "content-type": "application/json" },
			});
		}),
	);
};

const setWidth = (width: number) => {
	vi.stubGlobal("innerWidth", width);
	act(() => {
		window.dispatchEvent(new Event("resize"));
	});
};

const enterDirectly = async (path: string) => {
	window.history.replaceState({}, "", path);
	render(<AppRouter />);
	await screen.findByRole("navigation", { name: "サイドバー" });
};
const reload = async (path: string) => {
	await enterDirectly(path);
	cleanup();
	requestedPaths = [];
	await enterDirectly(path);
};
const moveInside = async (path: string) => {
	await enterDirectly("/kakuu/meetings");
	await screen.findByRole("heading", { name: "会議" });
	requestedPaths = [];
	act(() => {
		history.pushState(null, "", path);
		window.dispatchEvent(new PopStateEvent("popstate"));
	});
};
const entries = [
	{ entry: "opening the address", enter: enterDirectly },
	{ entry: "reloading", enter: reload },
	{ entry: "moving inside the application", enter: moveInside },
];

const managementScreens = [
	{
		path: "/kakuu/settings/organizations",
		heading: "組織",
		control: "CSV をアップロード",
		refusal: "組織を見る権限がありません",
		request: "/organizations",
	},
	{
		path: "/kakuu/settings/users",
		heading: "ユーザー",
		control: "招待",
		refusal: "ユーザーを見る権限がありません",
		request: "/users",
	},
	{
		path: "/kakuu/settings/users/user-1",
		heading: "ユーザー詳細",
		control: "保存",
		refusal: "ユーザーを見る権限がありません",
		request: "/users/user-1",
	},
	{
		path: "/kakuu/settings/roles",
		heading: "ロール",
		control: "ロールを追加",
		refusal: "ロールを見る権限がありません",
		request: "/roles",
	},
	{
		path: "/kakuu/settings/roles/role-1",
		heading: "ロール詳細",
		control: "保存",
		refusal: "ロールを見る権限がありません",
		request: "/roles/role-1",
	},
	{
		path: "/kakuu/settings/tenant",
		heading: "テナント設定",
		control: "保存",
		refusal: "テナントの設定を見る権限がありません",
		request: "/tenant",
	},
];

const flags = [
	{ flag: "on", paid: true },
	{ flag: "off", paid: false },
];

beforeEach(() => {
	vi.stubGlobal("innerWidth", 1280);
	localStorage.clear();
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	window.history.replaceState({}, "", "/");
});

describe.each(flags)(
	"management menu entries with paid sign-up $flag",
	({ paid }) => {
		const labels = ["組織", "ユーザー", "ロール", "テナント"];
		const shownLabels = () =>
			within(screen.getByRole("navigation", { name: "サイドバー" }))
				.getAllByRole("link")
				.map((link) => link.textContent)
				.filter((label) => labels.includes(label ?? ""));

		it.each(entries)(
			"are shown to a permitted user and hidden from others after $entry",
			async ({ enter }) => {
				signIn(managementPermissions, paid);
				await enter("/kakuu/facilitators");
				expect(shownLabels()).toEqual(labels);
				cleanup();
				signIn(viewerPermissions, paid);
				await enter("/kakuu/facilitators");
				expect(shownLabels()).toEqual([]);
				expect(screen.getByRole("link", { name: "会議" })).toBeInTheDocument();
			},
		);
	},
);

describe.each(flags)(
	"management screens with paid sign-up $flag",
	({ paid }) => {
		const cases = managementScreens.flatMap((management) =>
			entries.map((entry) => ({ ...management, ...entry })),
		);

		it.each(cases)(
			"$path keeps its content for a permitted user after $entry",
			async ({ path, heading, control, refusal, enter }) => {
				signIn(managementPermissions, paid);
				await enter(path);
				expect(
					await screen.findByRole("heading", { name: heading, level: 1 }),
				).toBeInTheDocument();
				expect(
					await screen.findByRole("button", { name: control }),
				).toBeInTheDocument();
				expect(screen.queryByText(refusal)).toBeNull();
			},
		);

		it.each(cases)(
			"$path tells a user without the permission and shows no list or button after $entry",
			async ({ path, heading, control, refusal, request, enter }) => {
				signIn(viewerPermissions, paid);
				await enter(path);
				expect(await screen.findByRole("alert")).toHaveTextContent(refusal);
				expect(
					screen.getByRole("heading", { name: heading, level: 1 }),
				).toBeInTheDocument();
				expect(screen.queryByRole("button", { name: control })).toBeNull();
				expect(screen.queryByRole("table")).toBeNull();
				expect(requestedPaths).not.toContain(request);
				if (paid) expect(document.title).toContain(heading);
			},
		);
	},
);

describe.each(flags)(
	"lists after the window width changes with paid sign-up $flag",
	({ paid }) => {
		const lists = [
			{
				path: "/kakuu/meetings",
				desktop: ".meeting-desktop-list",
				mobile: ".meeting-mobile-list",
			},
			{
				path: "/kakuu/facilitators",
				desktop: ".facilitator-table",
				mobile: ".facilitator-card a",
			},
		];
		const cases = lists.flatMap((list) =>
			entries.flatMap((entry) =>
				[
					{ holder: "a manager", permissions: managementPermissions },
					{ holder: "a viewer", permissions: viewerPermissions },
				].map((holder) => ({ ...list, ...entry, ...holder })),
			),
		);

		it.each(cases)(
			"$path keeps showing its rows to $holder after $entry",
			async ({ path, desktop, mobile, permissions, enter }) => {
				signIn(permissions, paid);
				await enter(path);
				await waitFor(() =>
					expect(document.querySelector(desktop)).not.toBeNull(),
				);
				expect(document.querySelector(mobile)).toBeNull();
				setWidth(390);
				await waitFor(() =>
					expect(document.querySelector(mobile)).not.toBeNull(),
				);
				expect(document.querySelector(desktop)).toBeNull();
				setWidth(844);
				expect(document.querySelector(mobile)).not.toBeNull();
				setWidth(1280);
				expect(document.querySelector(desktop)).not.toBeNull();
				expect(document.querySelector(mobile)).toBeNull();
			},
		);
	},
);

describe.each(flags)(
	"user menu button on a phone with paid sign-up $flag",
	({ paid }) => {
		const cases = entries.flatMap((entry) =>
			[managementPermissions, viewerPermissions].map((permissions) => ({
				...entry,
				permissions,
				holder: permissions === viewerPermissions ? "a viewer" : "a manager",
			})),
		);

		it.each(cases)(
			"shows a person picture to $holder and opens the menu after $entry",
			async ({ permissions, enter }) => {
				signIn(permissions, paid);
				await enter("/kakuu/facilitators");
				setWidth(390);
				const trigger = screen.getByRole("button", { name: "ユーザー" });
				await waitFor(() =>
					expect(trigger.querySelector("svg[data-icon='user']")).not.toBeNull(),
				);
				expect(trigger).toHaveTextContent("");
				expect(trigger).not.toHaveTextContent("◉");
				fireEvent.click(trigger);
				expect(
					screen.getByRole("menuitem", { name: "自分のアカウント" }),
				).toBeInTheDocument();
				expect(
					screen.getByRole("menuitem", { name: "ログアウト" }),
				).toBeInTheDocument();
			},
		);
	},
);

describe.each(flags)(
	"user management without role management with paid sign-up $flag",
	({ paid }) => {
		const permissions = ["viewMeetingRecords", "inviteAndManageUsers"];

		it.each(entries)("lists the users after $entry", async ({ enter }) => {
			signIn(permissions, paid);
			await enter("/kakuu/settings/users");
			expect(await screen.findByText(user.email)).toBeInTheDocument();
			expect(screen.getByRole("button", { name: "招待" })).toBeInTheDocument();
		});

		it.each(entries)(
			"tells that the user detail cannot be shown after $entry",
			async ({ enter }) => {
				signIn(permissions, paid);
				await enter("/kakuu/settings/users/user-1");
				expect(
					await screen.findByText("このユーザーを表示する権限がありません"),
				).toBeInTheDocument();
				expect(screen.queryByRole("button", { name: "保存" })).toBeNull();
			},
		);
	},
);
