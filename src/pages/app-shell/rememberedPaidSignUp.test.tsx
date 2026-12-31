import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppShellPage from "./AppShellPage";
import { AuthConfigProvider } from "./adapter/repository/AuthConfigProvider";
import {
	rememberedPaidSignUpEnabled,
	rememberPaidSignUpEnabled,
} from "../../components/ui/paidSignUpFlag";

const key = "facilitator-paid-sign-up-enabled";

beforeEach(() => {
	localStorage.clear();
	vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
});

afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.unstubAllGlobals();
});

describe("remembered paid sign-up flag", () => {
	it("shows the base paragraph on a first visit, when nothing is remembered", () => {
		const { container } = render(
			<AppShellPage route={{ screen: "meetings", tenantSlug: "acme" }} />,
		);
		expect(container.querySelector("p")).toHaveTextContent("読み込み中");
		expect(container.querySelector(".app-shell-loading")).toBeNull();
		expect(localStorage.length).toBe(0);
	});

	it("shows the styled loading frame while the session loads when the flag was on before", () => {
		localStorage.setItem(key, "on");
		const { container } = render(
			<AppShellPage route={{ screen: "meetings", tenantSlug: "acme" }} />,
		);
		expect(container.querySelector(".app-shell-loading")).not.toBeNull();
		expect(screen.getByRole("status")).toHaveTextContent("読み込み中");
	});

	it("stores nothing when the flag is off and nothing was stored", () => {
		rememberPaidSignUpEnabled(false);
		expect(localStorage.length).toBe(0);
		expect(rememberedPaidSignUpEnabled()).toBe(false);
	});

	it("remembers an on flag and removes it again when the flag turns off", () => {
		rememberPaidSignUpEnabled(true);
		expect(localStorage.getItem(key)).toBe("on");
		expect(rememberedPaidSignUpEnabled()).toBe(true);
		rememberPaidSignUpEnabled(false);
		expect(localStorage.length).toBe(0);
		expect(rememberedPaidSignUpEnabled()).toBe(false);
	});

	describe("after the session load ends", () => {
		const json = (body: unknown) =>
			new Response(JSON.stringify(body), {
				status: 200,
				headers: { "content-type": "application/json" },
			});
		const sessionBody = {
			name: "Example user",
			email: "user@example.test",
			tenantName: "Example tenant",
			tenantSlug: "example",
			isSuperAdmin: false,
			permissions: [],
			paidSignUpEnabled: false,
			tenantAccessStop: null,
		};
		const stubMe = (response: () => Response) =>
			vi.stubGlobal(
				"fetch",
				vi.fn((input: RequestInfo | URL) => {
					if (String(input).endsWith("/me")) return Promise.resolve(response());
					return new Promise<Response>(() => undefined);
				}),
			);

		it("renders nothing paid and keeps the base title when no session is found", async () => {
			document.title = "base title";
			localStorage.setItem(key, "on");
			stubMe(() => new Response("", { status: 401 }));
			const { container } = render(
				<AppShellPage route={{ screen: "notFound" }} />,
			);
			await waitFor(() =>
				expect(container.querySelector(".ui-loading")).toBeNull(),
			);
			expect(container.innerHTML).toBe("");
			expect(document.title).toBe("base title");
		});

		it("removes the remembered value and shows the base page when the server flag is off", async () => {
			localStorage.setItem(key, "on");
			stubMe(() => json(sessionBody));
			const { container } = render(
				<AppShellPage route={{ screen: "meetings", tenantSlug: "example" }} />,
			);
			await waitFor(() => expect(localStorage.getItem(key)).toBeNull());
			expect(container.querySelector(".app-shell-loading")).toBeNull();
			expect(document.documentElement.hasAttribute("data-paid-sign-up")).toBe(
				false,
			);
		});
	});

	it("removes a stale remembered value when the config request reports the flag off", async () => {
		localStorage.setItem(key, "on");
		vi.stubGlobal(
			"fetch",
			vi.fn(() =>
				Promise.resolve(
					new Response(
						JSON.stringify({ googleLogin: false, paidSignUpEnabled: false }),
						{
							status: 200,
							headers: { "content-type": "application/json" },
						},
					),
				),
			),
		);
		render(
			<AuthConfigProvider>
				<p>child</p>
			</AuthConfigProvider>,
		);
		await waitFor(() => expect(localStorage.getItem(key)).toBeNull());
	});
});
