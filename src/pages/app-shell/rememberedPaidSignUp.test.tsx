import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppShellPage from "./AppShellPage";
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
});
