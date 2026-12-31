import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SettingsBillingPage from "./index";

type Route = () => Response | Promise<Response>;

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const contract = (overrides: Record<string, unknown> = {}) => ({
	status: "active",
	planId: "plan-standard",
	currentPeriodStartIso: "2026-12-01T15:00:00Z",
	currentPeriodEndIso: "2027-01-31T14:59:59Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	includedMeetingMinutes: 1500,
	usedMeetingMinutes: 0,
	remainingMeetingMinutes: 1500,
	monthlyAmountIncludingTaxYen: 44000,
	monthlyAmountExcludingTaxYen: 40000,
	...overrides,
});

const billingWith = (status: string) =>
	json({ contract: contract({ status }), payments: [] });

const answers = (...routes: Route[]) => {
	let index = 0;
	const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
		const method = init?.method ?? "GET";
		if (method !== "GET" || String(input) !== "/api/billing")
			return Promise.reject(new Error(`unexpected request ${method} ${input}`));
		const route = routes[Math.min(index, routes.length - 1)];
		index += 1;
		return Promise.resolve(route());
	});
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
};

const settle = (ms: number) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});

const returnedFrom = (search: string) => {
	window.history.replaceState({}, "", `/kakuu/settings/billing${search}`);
};

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	returnedFrom("");
});

describe("settings billing page: payment failure after checkout return", () => {
	it("paymentFailed after checkout=success shows the plan section, the status badge and an enabled cancel button instead of only the confirmation panel", async () => {
		returnedFrom("?checkout=success");
		answers(() => billingWith("paymentFailed"));
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await settle(0);
		expect(screen.queryByText("お支払いを確認しています")).toBeNull();
		expect(screen.getByText("ご契約プラン")).toBeInTheDocument();
		expect(screen.getByText("支払い失敗")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "解約する" })).toBeEnabled();
	});
});
