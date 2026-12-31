import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "./index";

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { "content-type": "application/json" },
	});

const session = {
	name: "Test User",
	email: "user@example.com",
	tenantName: "Example Tenant",
	tenantSlug: "example",
	isSuperAdmin: false,
	permissions: [],
	paidSignUpEnabled: false,
	tenantAccessStop: null,
};

afterEach(() => {
	vi.unstubAllGlobals();
	window.history.replaceState({}, "", "/");
});

describe("signed-in page when the auth config arrives after the page rendered", () => {
	it("keeps the typed search text and the input node when the config switches to paid", async () => {
		let resolveConfig: (response: Response) => void = () => {};
		const config = new Promise<Response>((resolve) => {
			resolveConfig = resolve;
		});
		vi.stubGlobal(
			"fetch",
			vi.fn((input: RequestInfo | URL) => {
				const url = String(input);
				if (url.endsWith("/auth/config")) return config;
				if (url.endsWith("/me")) return Promise.resolve(json(session));
				return new Promise<Response>(() => undefined);
			}),
		);
		window.history.replaceState({}, "", "/example/meetings");

		render(<AppRouter />);
		const searchBefore = await screen.findByLabelText("検索");
		fireEvent.change(searchBefore, { target: { value: "weekly sync" } });

		await act(async () => {
			resolveConfig(json({ paidSignUpEnabled: true }));
			await new Promise((done) => setTimeout(done, 0));
		});

		const searchAfter = await screen.findByLabelText("検索");
		expect(searchAfter).toBe(searchBefore);
		expect(searchAfter).toHaveValue("weekly sync");
	});
});
