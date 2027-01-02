import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthConfigProvider } from "../app-shell/adapter/repository/AuthConfigProvider";
import LoginPage from "./index";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: vi.fn(),
}));

describe("LoginPage contract", () => {
	it("shows Google login only when the auth config enables it", async () => {
		vi.mocked(facilitatorApiClient).mockImplementation(async (path) => {
			if (path === "/auth/config") return { googleLogin: true };
			throw new Error(`unexpected path: ${path}`);
		});

		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);

		expect(
			await screen.findByRole("button", { name: "Google でログイン" }),
		).toHaveAttribute("data-oauth-path", "/api/auth/google");
	});

	it("redirects password login to the tenant returned by the session", async () => {
		vi.mocked(facilitatorApiClient).mockImplementation(async (path) => {
			if (path === "/login") return { ok: true };
			if (path === "/me") return { tenantSlug: "kakuu-ws" };
			throw new Error(`unexpected path: ${path}`);
		});
		vi.stubGlobal("location", { href: "/login" });

		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		fireEvent.change(screen.getByLabelText("メール"), {
			target: { value: "shiraishi.misaki@kakuu.example" },
		});
		fireEvent.change(screen.getByLabelText("パスワード"), {
			target: { value: "password" },
		});
		fireEvent.submit(screen.getByRole("form"));

		await waitFor(() => {
			expect(location.href).toBe("/kakuu-ws/meetings?q=&status=&organization=");
		});
	});
	it("shows the two-factor code form after Google sign-in and finishes with the code only", async () => {
		vi.mocked(facilitatorApiClient).mockImplementation(async (path) => {
			if (path === "/auth/config")
				return { googleLogin: true, paidSignUpEnabled: true };
			if (path === "/login/two-factor") return { ok: true };
			if (path === "/me") return { tenantSlug: "kakuu-ws" };
			throw new Error(`unexpected path: ${path}`);
		});
		vi.stubGlobal("location", { href: "/login", search: "?twoFactor=1" });

		render(
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>,
		);
		expect(
			await screen.findByRole("form", { name: "二要素認証" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("form", { name: "ログイン" })).toBeNull();
		fireEvent.change(screen.getByLabelText("認証コード"), {
			target: { value: "123456" },
		});
		fireEvent.submit(screen.getByRole("form", { name: "二要素認証" }));

		await waitFor(() => {
			expect(location.href).toBe("/kakuu-ws/meetings?q=&status=&organization=");
		});
		expect(facilitatorApiClient).toHaveBeenCalledWith("/login/two-factor", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ code: "123456" }),
		});
	});
});
