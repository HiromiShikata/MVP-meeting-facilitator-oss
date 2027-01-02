import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Badge, Button } from "../components/ui";
import { AppRouter } from "./app-shell";

const jsonResponse = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { "content-type": "application/json" },
	});

const neverResolving = () => new Promise<Response>(() => undefined);

const session = {
	id: "user-owner",
	name: "Owner Example",
	email: "owner@example.com",
	tenantId: "tenant-example",
	tenantName: "Example Tenant Inc.",
	tenantSlug: "example-tenant",
	isSuperAdmin: false,
	permissions: [],
};

const stubFetch = (
	respond: (path: string) => Promise<Response>,
): ReturnType<typeof vi.fn> => {
	const fetchMock = vi.fn((input: RequestInfo | URL) => respond(String(input)));
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
};

const requestedPaths = (fetchMock: ReturnType<typeof vi.fn>) =>
	fetchMock.mock.calls.map(([input]) => String(input));

beforeEach(() => {
	document.title = "Facilitator";
	document.documentElement.removeAttribute("data-paid-sign-up");
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("signed-in pages with the paid sign-up flag OFF", () => {
	it("request only the session and never the auth config", async () => {
		const fetchMock = stubFetch((path) =>
			path.endsWith("/api/me")
				? Promise.resolve(jsonResponse(session))
				: neverResolving(),
		);
		window.history.replaceState({}, "", "/example-tenant/meetings");
		render(<AppRouter />);
		await waitFor(() =>
			expect(document.querySelector("main.meetings-page")).not.toBeNull(),
		);
		expect(
			requestedPaths(fetchMock).some((path) => path.endsWith("/auth/config")),
		).toBe(false);
		expect(
			requestedPaths(fetchMock).some((path) => path.endsWith("/api/me")),
		).toBe(true);
	});

	it("keep the base document title and marker", async () => {
		stubFetch((path) =>
			path.endsWith("/api/me")
				? Promise.resolve(jsonResponse(session))
				: neverResolving(),
		);
		window.history.replaceState({}, "", "/example-tenant/meetings");
		render(<AppRouter />);
		await waitFor(() =>
			expect(document.querySelector("main.meetings-page")).not.toBeNull(),
		);
		expect(document.title).toBe("Facilitator");
		expect(document.documentElement.hasAttribute("data-paid-sign-up")).toBe(
			false,
		);
	});

	it("shows the base loading paragraph while the session loads", () => {
		stubFetch(() => neverResolving());
		window.history.replaceState({}, "", "/example-tenant/meetings");
		const { container } = render(<AppRouter />);
		expect(container.querySelector("p")?.textContent).toBe("読み込み中");
		expect(container.querySelector(".ui-loading")).toBeNull();
	});
});

describe("public paid routes with the paid sign-up flag OFF", () => {
	it("looks up the config once and shows the base loading paragraph until it answers", () => {
		const fetchMock = stubFetch(() => neverResolving());
		window.history.replaceState({}, "", "/pricing");
		const { container } = render(<AppRouter />);
		expect(container.querySelector("p")?.textContent).toBe("読み込み中");
		expect(requestedPaths(fetchMock)).toEqual([
			expect.stringMatching(/\/auth\/config$/),
		]);
	});
});

describe("shared components with no variant or tone", () => {
	it("render the base Button markup", () => {
		const { container } = render(<Button>保存</Button>);
		expect(container.innerHTML).toBe(
			'<button class="ui-button" style="background-color: rgb(27, 42, 65); color: rgb(255, 255, 255);">保存</button>',
		);
	});

	it("render the base Badge markup", () => {
		const { container } = render(<Badge>有効</Badge>);
		expect(container.innerHTML).toBe('<span class="ui-badge">有効</span>');
	});

	it("add the variant class only when a variant is passed", () => {
		const { container } = render(<Button variant="secondary">戻る</Button>);
		expect(container.querySelector("button")?.className).toBe(
			"ui-button ui-button-secondary",
		);
	});
});
