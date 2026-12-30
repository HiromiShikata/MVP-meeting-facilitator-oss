import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "./index";

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { "content-type": "application/json" },
	});

const stubConfig = (config: Promise<Response>) => {
	vi.stubGlobal(
		"fetch",
		vi.fn((input: RequestInfo | URL) => {
			if (String(input).endsWith("/auth/config"))
				return Promise.resolve(config);
			return new Promise<Response>(() => undefined);
		}),
	);
};

const enterPath = (path: string) => {
	window.history.replaceState({}, "", path);
};

const renderedHtmlAt = async (path: string) => {
	stubConfig(Promise.resolve(json({ paidSignUpEnabled: false })));
	enterPath(path);
	const { container, unmount } = render(<AppRouter />);
	await screen.findByText("ページが見つかりません");
	const html = container.innerHTML;
	unmount();
	vi.unstubAllGlobals();
	return html;
};

afterEach(() => {
	vi.unstubAllGlobals();
	enterPath("/");
});

describe("public pages while paid sign-up is switched off", () => {
	it.each([
		"/signup",
		"/verify-email",
		"/signup/confirm",
		"/pricing",
		"/terms",
		"/privacy",
		"/password-reset",
	])(
		"%s renders exactly like an unknown address while paid sign-up is off",
		async (path) => {
			const disabled = await renderedHtmlAt(path);
			const unknown = await renderedHtmlAt("/no-such-page");
			// React generates a different useId per render; compare the markup without it.
			expect(disabled.replace(/_r_[0-9a-z]+_/g, "")).toBe(
				unknown.replace(/_r_[0-9a-z]+_/g, ""),
			);
			expect(disabled).not.toContain("お申込みは受け付けていません");
		},
	);

	it("shows the loading state inside the public layout before the config is known", async () => {
		stubConfig(new Promise<Response>(() => undefined));
		enterPath("/signup");
		const { container } = render(<AppRouter />);
		expect(await screen.findByRole("status")).toHaveTextContent("読み込み中");
		expect(container.querySelector("main.public-main")).not.toBeNull();
	});

	it("shows the not-found card with a link to login for an unknown address", async () => {
		stubConfig(Promise.resolve(json({ paidSignUpEnabled: false })));
		enterPath("/no-such-page");
		const { container } = render(<AppRouter />);
		expect(
			await screen.findByRole("heading", { name: "ページが見つかりません" }),
		).toBeInTheDocument();
		expect(container.querySelector("main.public-main")).not.toBeNull();
		expect(screen.getByRole("link", { name: "ログインへ" })).toHaveAttribute(
			"href",
			"/login",
		);
	});
});

const session = {
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	tenantName: "架空商事株式会社",
	tenantSlug: "kakuu",
	isSuperAdmin: false,
	permissions: [],
	paidSignUpEnabled: false,
	tenantAccessStop: null,
};

const stubSignedIn = (currentSession: unknown | null) => {
	vi.stubGlobal(
		"fetch",
		vi.fn((input: RequestInfo | URL) => {
			const url = String(input);
			if (url.endsWith("/auth/config"))
				return Promise.resolve(json({ paidSignUpEnabled: false }));
			if (url.endsWith("/api/me") || url.endsWith("/me"))
				return Promise.resolve(
					currentSession === null
						? new Response("", { status: 401 })
						: json(currentSession),
				);
			return new Promise<Response>(() => undefined);
		}),
	);
};

describe("unknown address", () => {
	it("keeps the menu and the app shell for a signed-in user inside the tenant's path", async () => {
		stubSignedIn(session);
		enterPath("/kakuu/no-such-page");
		const { container } = render(<AppRouter />);
		expect(
			await screen.findByRole("button", { name: "メニュー" }),
		).toBeInTheDocument();
		expect(container.querySelector(".app-shell")).not.toBeNull();
		expect(container.querySelector("main.public-main")).toBeNull();
		expect(screen.getByText("ページが見つかりません")).toBeInTheDocument();
	});

	it("shows the public not-found card to a signed-out visitor", async () => {
		stubSignedIn(null);
		enterPath("/kakuu/no-such-page");
		const { container } = render(<AppRouter />);
		expect(
			await screen.findByRole("heading", { name: "ページが見つかりません" }),
		).toBeInTheDocument();
		expect(container.querySelector("main.public-main")).not.toBeNull();
		expect(container.querySelector(".app-shell")).toBeNull();
	});
});
