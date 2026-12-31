import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AccountPage from "./account/index";
import AppShellPage from "./app-shell/AppShellPage";
import { AppRouter } from "./app-shell/index";
import FacilitatorsPage from "./facilitators/index";
import { AuthConfigProvider } from "./app-shell/adapter/repository/AuthConfigProvider";
import LoginPage from "./login/index";
import MeetingDetailPage from "./meeting-detail/index";
import MeetingsPage from "./meetings/index";
import SettingsTenantPage from "./settings-tenant/index";

const jsonResponse = (value: unknown) =>
	new Response(JSON.stringify(value), {
		status: 200,
		headers: { "content-type": "application/json" },
	});

const neverResolving = () => new Promise<Response>(() => {});

const stubApi = (
	paidSignUpEnabled: boolean | null,
	respond: (path: string) => Promise<Response>,
) => {
	vi.stubGlobal(
		"fetch",
		vi.fn((input: RequestInfo | URL) => {
			const path = String(input);
			if (path.endsWith("/api/auth/config"))
				return Promise.resolve(
					jsonResponse(
						paidSignUpEnabled === null
							? { googleLogin: false }
							: { googleLogin: false, paidSignUpEnabled },
					),
				);
			return respond(path);
		}),
	);
};

const settle = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	window.history.replaceState({}, "", "/");
	document.documentElement.removeAttribute("data-paid-sign-up");
});

describe("login page with the paid sign-up flag OFF", () => {
	it("renders only the base login markup", async () => {
		stubApi(false, neverResolving);
		const { container } = render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		await settle();
		const page = container.querySelector("main.login-page");
		expect(page).not.toBeNull();
		expect(page?.children).toHaveLength(1);
		const form = page?.querySelector("form.login-form");
		expect(form).not.toBeNull();
		expect(form?.querySelectorAll("a")).toHaveLength(0);
		expect(form?.querySelectorAll("button")).toHaveLength(1);
		expect(container.textContent).toBe("ログインメールパスワードログイン");
	});

	it("has no data-paid-sign-up attribute on the document element", async () => {
		stubApi(false, neverResolving);
		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		await settle();
		expect(document.documentElement.hasAttribute("data-paid-sign-up")).toBe(
			false,
		);
	});

	it("reads the auth config that lacks paidSignUpEnabled as OFF", async () => {
		stubApi(null, neverResolving);
		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		await settle();
		expect(document.documentElement.hasAttribute("data-paid-sign-up")).toBe(
			false,
		);
	});
});

describe("pages keep the document title with the paid sign-up flag OFF", () => {
	it.each([
		{ label: "meetings", page: <MeetingsPage tenantSlug="example-tenant" /> },
		{
			label: "facilitators",
			page: <FacilitatorsPage tenantSlug="example-tenant" />,
		},
		{ label: "account", page: <AccountPage tenantSlug="example-tenant" /> },
		{
			label: "settings",
			page: <SettingsTenantPage tenantSlug="example-tenant" />,
		},
	])("does not change document.title on the $label page", async ({ page }) => {
		document.title = "sentinel-title";
		stubApi(false, neverResolving);
		render(page);
		await settle();
		expect(document.title).toBe("sentinel-title");
	});
});

describe("base list and loading screens with the paid sign-up flag OFF", () => {
	it("shows no added empty message in a list with no rows", async () => {
		stubApi(false, (path) =>
			path.startsWith("/api/meetings")
				? Promise.resolve(
						jsonResponse({
							meetings: [],
							organizations: [],
							facilitators: [],
							canChangeFacilitator: false,
						}),
					)
				: neverResolving(),
		);
		const { container } = render(<MeetingsPage tenantSlug="example-tenant" />);
		await settle();
		expect(container.querySelectorAll("tbody tr")).toHaveLength(0);
		expect(container.querySelector("tbody")?.textContent ?? "").toBe("");
		expect(container.textContent).not.toMatch(/ありません|見つかりません|該当/);
	});

	it("shows the base loading text on a loading screen", async () => {
		stubApi(false, neverResolving);
		const { container } = render(
			<MeetingDetailPage
				tenantSlug="example-tenant"
				meetingId="meeting-a6"
				tab={"summary" as never}
			/>,
		);
		await settle();
		expect(container.textContent).toBe("読み込み中");
	});
});

const renderSignedInShell = async (paidSignUpEnabled: boolean) => {
	vi.stubGlobal(
		"fetch",
		vi.fn((input: RequestInfo | URL) => {
			const path = String(input);
			if (path.endsWith("/api/auth/config"))
				return Promise.resolve(
					jsonResponse(
						paidSignUpEnabled
							? { googleLogin: false, paidSignUpEnabled: true }
							: { googleLogin: false },
					),
				);
			if (path.endsWith("/api/me"))
				return Promise.resolve(
					jsonResponse({
						id: "user-owner",
						name: "Owner Example",
						email: "owner@example.com",
						tenantId: "tenant-example",
						tenantName: "Example Tenant Inc.",
						tenantSlug: "example-tenant",
						isSuperAdmin: false,
						...(paidSignUpEnabled
							? { paidSignUpEnabled: true, permissions: [] }
							: {}),
					}),
				);
			return neverResolving();
		}),
	);
	window.history.replaceState({}, "", "/example-tenant/meetings");
	render(<AppRouter />);
	await waitFor(() => {
		expect(document.querySelector("main.meetings-page")).not.toBeNull();
	});
};

describe("document element paid sign-up marker", () => {
	it("has no data-paid-sign-up attribute on an app shell loading screen with the flag OFF", async () => {
		stubApi(false, neverResolving);
		render(<AppShellPage route={"meetings" as never} />);
		await settle();
		expect(document.documentElement.hasAttribute("data-paid-sign-up")).toBe(
			false,
		);
	});

	it("has no data-paid-sign-up attribute on the signed-in shell with the flag OFF", async () => {
		await renderSignedInShell(false);
		expect(document.documentElement.hasAttribute("data-paid-sign-up")).toBe(
			false,
		);
	});

	it("sets data-paid-sign-up to on on the signed-in shell with the flag ON", async () => {
		await renderSignedInShell(true);
		expect(document.documentElement.getAttribute("data-paid-sign-up")).toBe(
			"on",
		);
	});

	it("sets data-paid-sign-up to on with the flag ON", async () => {
		stubApi(true, neverResolving);
		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		await settle();
		expect(document.documentElement.getAttribute("data-paid-sign-up")).toBe(
			"on",
		);
	});
});

describe("titles with the paid sign-up flag ON", () => {
	it("renders the login page title", async () => {
		stubApi(true, neverResolving);
		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		await settle();
		await waitFor(() => {
			expect(document.title).toBe("ログイン");
		});
	});

	it("renders the meetings page title", async () => {
		stubApi(true, (path) =>
			path.startsWith("/api/meetings")
				? Promise.resolve(
						jsonResponse({
							meetings: [],
							organizations: [],
							facilitators: [],
							canChangeFacilitator: false,
						}),
					)
				: neverResolving(),
		);
		render(
			<AuthConfigProvider>
				<MeetingsPage tenantSlug="example-tenant" />
			</AuthConfigProvider>,
		);
		await settle();
		await waitFor(() => {
			expect(document.title).toBe("会議");
		});
	});
});
