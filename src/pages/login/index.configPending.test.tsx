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
			target: { value: "shiraishi.misaki@kakuu.example" },
		});

		await act(async () => {
			config.resolve({ googleLogin: false, paidSignUpEnabled: false });
		});

		expect(container.querySelector("main.login-page")).toBe(plainMain);
		expect(screen.getByLabelText("メール")).toHaveValue(
			"shiraishi.misaki@kakuu.example",
		);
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
				if (path === "/invitations/tok") return { name: "白石美咲" };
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
		await screen.findByText("白石美咲");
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
			target: { value: "shiraishi.misaki@kakuu.example" },
		});

		await act(async () => {
			config.resolve({ googleLogin: false, paidSignUpEnabled: true });
		});

		expect(await screen.findByRole("link", { name: "新規登録" })).toBeVisible();
		const emailAfter = screen.getByLabelText("メール");
		expect(emailAfter).toBe(emailBefore);
		expect(emailAfter).toHaveValue("shiraishi.misaki@kakuu.example");
	});
});
