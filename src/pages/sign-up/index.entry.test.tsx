import { render, screen, waitFor } from "@testing-library/react";
import { useLayoutEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignUpPage } from "./index";
import type { SignUpStep } from "./domain/SignUp";

function stepForPath(path: string): SignUpStep {
	if (path === "/verify-email") return "emailVerification";
	if (path === "/signup/confirm") return "confirmation";
	return "account";
}

function SignUpHost() {
	const [path, setPath] = useState(() => window.location.pathname);
	useLayoutEffect(() => {
		const onPopState = () => setPath(window.location.pathname);
		window.addEventListener("popstate", onPopState);
		onPopState();
		return () => window.removeEventListener("popstate", onPopState);
	}, []);
	return <SignUpPage step={stepForPath(path)} />;
}

beforeEach(() => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => {
			throw new Error("no request is expected before values are entered");
		}),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("SignUpPage direct entry without entered values", () => {
	it("returns to the account step from every later step", async () => {
		const results: Array<{
			entered: string;
			path: string;
			formShown: boolean;
		}> = [];
		for (const entered of ["/verify-email", "/signup/confirm"]) {
			window.history.replaceState(null, "", entered);
			const { unmount } = render(<SignUpHost />);
			await waitFor(() => {
				expect(window.location.pathname).toBe("/signup");
			});
			const formShown = await screen
				.findByRole("button", { name: "確認メールを送信" })
				.then(() => true)
				.catch(() => false);
			results.push({ entered, path: window.location.pathname, formShown });
			unmount();
		}
		expect(results).toEqual([
			{ entered: "/verify-email", path: "/signup", formShown: true },
			{ entered: "/signup/confirm", path: "/signup", formShown: true },
		]);
	});
});
