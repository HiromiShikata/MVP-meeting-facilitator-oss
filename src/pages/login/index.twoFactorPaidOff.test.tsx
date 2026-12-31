import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthConfigProvider } from "../app-shell/adapter/repository/AuthConfigProvider";
import LoginPage from "./index";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: vi.fn(),
}));

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.mocked(facilitatorApiClient).mockReset();
});

const authConfigs = [
	{
		label: "paid sign-up is off",
		authConfig: async () => ({ googleLogin: false, paidSignUpEnabled: false }),
	},
	{
		label: "/auth/config fails",
		authConfig: async () => {
			throw new Error("unavailable");
		},
	},
];

describe.each(authConfigs)("two-factor login when $label", ({ authConfig }) => {
	const renderPage = (search: string) => {
		vi.mocked(facilitatorApiClient).mockImplementation(async (path) => {
			if (path === "/auth/config") return authConfig();
			if (path === "/login")
				return { ok: true, twoFactorRequired: true, challengeToken: "t" };
			if (path === "/login/two-factor") return { ok: true };
			if (path === "/me") return { tenantSlug: "kakuu-ws" };
			throw new Error(`unexpected path: ${path}`);
		});
		vi.stubGlobal("location", { href: "/login", search });
		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
	};

	const submitCode = async () => {
		fireEvent.change(await screen.findByLabelText("認証コード"), {
			target: { value: "123456" },
		});
		fireEvent.submit(screen.getByRole("form", { name: "二要素認証" }));
		await waitFor(() => {
			expect(location.href).toBe("/kakuu-ws/meetings?q=&status=&organization=");
		});
	};

	it("shows the two-factor step after a password login that requires it", async () => {
		renderPage("");
		fireEvent.change(screen.getByLabelText("メール"), {
			target: { value: "user@example.com" },
		});
		fireEvent.change(screen.getByLabelText("パスワード"), {
			target: { value: "password" },
		});
		fireEvent.submit(screen.getByRole("form"));
		await submitCode();
		expect(facilitatorApiClient).toHaveBeenCalledWith(
			"/login/two-factor",
			expect.objectContaining({
				body: JSON.stringify({ challengeToken: "t", code: "123456" }),
			}),
		);
	});

	it("shows the two-factor step after a redirect login that requires it", async () => {
		renderPage("?twoFactor=1");
		await submitCode();
	});
});
