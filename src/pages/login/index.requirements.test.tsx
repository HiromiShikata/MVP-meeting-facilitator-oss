import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const authConfig = vi.hoisted(() => ({ paidSignUpEnabled: false }));

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: vi.fn(async () => ({
		googleLogin: false,
		paidSignUpEnabled: authConfig.paidSignUpEnabled,
	})),
}));

import LoginPage from "./index";
import { AuthConfigProvider } from "../app-shell/adapter/repository/AuthConfigProvider";

afterEach(() => {
	cleanup();
});

describe("login page with the twoFactor=1 query", () => {
	it.each([
		{
			paidSignUpEnabled: false,
			expectedTitle: "",
		},
		{
			paidSignUpEnabled: true,
			expectedTitle: "二要素認証",
		},
	])(
		"shows the two-factor screen only when paid sign-up is enabled (enabled=$paidSignUpEnabled)",
		async ({ paidSignUpEnabled, expectedTitle }) => {
			authConfig.paidSignUpEnabled = paidSignUpEnabled;
			document.title = "";
			window.history.pushState({}, "", "/login?twoFactor=1");
			render(
				<AuthConfigProvider>
					<LoginPage />
				</AuthConfigProvider>,
			);
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 0));
			});
			await waitFor(() => {
				expect(document.title).toBe(expectedTitle);
			});
		},
	);
});
