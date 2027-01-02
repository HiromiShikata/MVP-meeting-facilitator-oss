import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthConfigProvider } from "../app-shell/adapter/repository/AuthConfigProvider";
import LoginPage from "./index";
import InvitationAcceptPage from "../invitation-accept";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: vi.fn(),
}));

function pendingAuthConfig() {
	let resolve: (value: unknown) => void = () => {};
	const promise = new Promise((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.mocked(facilitatorApiClient).mockReset();
});

describe("login page while the auth config is still loading", () => {
	it("renders the plain login form and keeps typed values after a flag-OFF config arrives", async () => {
		const config = pendingAuthConfig();
		vi.mocked(facilitatorApiClient).mockImplementation(async (path) => {
			if (path === "/auth/config") return config.promise;
			throw new Error(`unexpected path: ${path}`);
		});

		const { container } = render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);

		const plainMain = container.querySelector("main.login-page");
		expect(plainMain).not.toBeNull();
		fireEvent.change(screen.getByLabelText("メール"), {
			target: { value: "user@example.com" },
		});

		await act(async () => {
			config.resolve({ googleLogin: false, paidSignUpEnabled: false });
		});

		expect(container.querySelector("main.login-page")).toBe(plainMain);
		expect(screen.getByLabelText("メール")).toHaveValue("user@example.com");
	});
});

describe("invitation accept page with the flag OFF config loading", () => {
	it("keeps the typed password and submits it after the config arrives", async () => {
		const config = pendingAuthConfig();
		const location = { href: "/invitations/tok" };
		vi.stubGlobal("location", location);
		vi.mocked(facilitatorApiClient).mockImplementation(
			async (path: string, init?: RequestInit) => {
				if (path === "/auth/config") return config.promise;
				if (path === "/invitations/tok") return { name: "Test User" };
				if (path === "/invitations/accept" && init?.method === "POST")
					return {};
				throw new Error(`unexpected path: ${path}`);
			},
		);

		render(
			<AuthConfigProvider>
				<InvitationAcceptPage token="tok" />
			</AuthConfigProvider>,
		);
		await screen.findByText("Test User");
		fireEvent.change(screen.getByLabelText("パスワード"), {
			target: { value: "invitation-password" },
		});

		await act(async () => {
			config.resolve({ googleLogin: false, paidSignUpEnabled: false });
		});
		expect(screen.getByLabelText("パスワード")).toHaveValue(
			"invitation-password",
		);

		fireEvent.click(screen.getByRole("button", { name: "保存" }));

		await waitFor(() => {
			expect(location.href).toBe("/login");
		});
		expect(facilitatorApiClient).toHaveBeenCalledWith(
			"/invitations/accept",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({
					invitationToken: "tok",
					password: "invitation-password",
				}),
			}),
		);
	});
});

describe("login page with paid sign-up ON while the config is loading", () => {
	it("keeps the typed email and the same input node when the config switches to the paid layout", async () => {
		const config = pendingAuthConfig();
		vi.mocked(facilitatorApiClient).mockImplementation(async (path) => {
			if (path === "/auth/config") return config.promise;
			throw new Error(`unexpected path: ${path}`);
		});

		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);

		const emailBefore = screen.getByLabelText("メール");
		fireEvent.change(emailBefore, {
			target: { value: "user@example.com" },
		});

		await act(async () => {
			config.resolve({ googleLogin: false, paidSignUpEnabled: true });
		});

		expect(await screen.findByRole("link", { name: "新規登録" })).toBeVisible();
		const emailAfter = screen.getByLabelText("メール");
		expect(emailAfter).toBe(emailBefore);
		expect(emailAfter).toHaveValue("user@example.com");
	});
});

function pendingConfigWithRoutes(routes: Record<string, unknown>) {
	const config = pendingAuthConfig();
	vi.mocked(facilitatorApiClient).mockImplementation(async (path) => {
		if (path === "/auth/config") return config.promise;
		if (path in routes) return routes[path];
		throw new Error(`unexpected path: ${path}`);
	});
	return config;
}

describe("login submit made before the auth config arrives", () => {
	it("sends a two-factor user to the code screen when the config arrives as paid", async () => {
		const config = pendingConfigWithRoutes({
			"/login": { ok: true, twoFactorRequired: true, challengeToken: "t" },
		});
		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		fireEvent.change(screen.getByLabelText("メール"), {
			target: { value: "user@example.com" },
		});
		fireEvent.change(screen.getByLabelText("パスワード"), {
			target: { value: "password" },
		});
		fireEvent.submit(screen.getByRole("form"));
		await waitFor(() =>
			expect(facilitatorApiClient).toHaveBeenCalledWith(
				"/login",
				expect.anything(),
			),
		);

		await act(async () => {
			config.resolve({ googleLogin: false, paidSignUpEnabled: true });
			await new Promise((done) => setTimeout(done, 0));
		});

		expect(screen.queryByText("ログインに失敗しました")).toBeNull();
		expect(screen.getByLabelText("認証コード")).toBeInTheDocument();
	});

	it("signs a normal user in and does not show an error when the config arrives as paid", async () => {
		const config = pendingConfigWithRoutes({
			"/login": { ok: true },
			"/me": { tenantSlug: "kakuu-ws" },
		});
		vi.stubGlobal("location", { href: "/login", search: "" });
		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		fireEvent.change(screen.getByLabelText("メール"), {
			target: { value: "user@example.com" },
		});
		fireEvent.change(screen.getByLabelText("パスワード"), {
			target: { value: "password" },
		});
		fireEvent.submit(screen.getByRole("form"));
		await waitFor(() =>
			expect(facilitatorApiClient).toHaveBeenCalledWith("/me"),
		);

		await act(async () => {
			config.resolve({ googleLogin: false, paidSignUpEnabled: true });
			await new Promise((done) => setTimeout(done, 0));
		});

		expect(screen.queryByText("ログインに失敗しました")).toBeNull();
		await waitFor(() => {
			expect(location.href).toBe("/kakuu-ws/meetings?q=&status=&organization=");
		});
	});
});

describe("login values typed while the config is pending", () => {
	it("keeps the email and password values and their input nodes when the config switches to paid", async () => {
		const config = pendingAuthConfig();
		vi.mocked(facilitatorApiClient).mockImplementation(async (path) => {
			if (path === "/auth/config") return config.promise;
			throw new Error(`unexpected path: ${path}`);
		});
		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		const emailBefore = screen.getByLabelText("メール");
		const passwordBefore = screen.getByLabelText("パスワード");
		fireEvent.change(emailBefore, { target: { value: "user@example.com" } });
		fireEvent.change(passwordBefore, { target: { value: "password" } });

		await act(async () => {
			config.resolve({ googleLogin: false, paidSignUpEnabled: true });
		});
		expect(await screen.findByRole("link", { name: "新規登録" })).toBeVisible();

		expect(screen.getByLabelText("メール")).toBe(emailBefore);
		expect(screen.getByLabelText("パスワード")).toBe(passwordBefore);
		expect(screen.getByLabelText("メール")).toHaveValue("user@example.com");
		expect(screen.getByLabelText("パスワード")).toHaveValue("password");
	});

	it("keeps the flag-OFF form, its values and the DOM unchanged when the config arrives", async () => {
		const config = pendingAuthConfig();
		vi.mocked(facilitatorApiClient).mockImplementation(async (path) => {
			if (path === "/auth/config") return config.promise;
			throw new Error(`unexpected path: ${path}`);
		});
		const { container } = render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		fireEvent.change(screen.getByLabelText("メール"), {
			target: { value: "user@example.com" },
		});
		const mainBefore = container.querySelector("main.login-page");
		const htmlBefore = container.innerHTML;

		await act(async () => {
			config.resolve({ googleLogin: false, paidSignUpEnabled: false });
		});

		expect(container.querySelector("main.login-page")).toBe(mainBefore);
		expect(container.innerHTML).toBe(htmlBefore);
		expect(screen.getByLabelText("メール")).toHaveValue("user@example.com");
	});
});
