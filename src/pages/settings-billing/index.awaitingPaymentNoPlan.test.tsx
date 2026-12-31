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

const pendingWithoutPlan = () =>
	json({
		contract: contract({
			status: "awaitingPayment",
			planId: "",
			includedMeetingMinutes: 0,
			usedMeetingMinutes: 0,
			remainingMeetingMinutes: 0,
			monthlyAmountIncludingTaxYen: 0,
			monthlyAmountExcludingTaxYen: 0,
		}),
		payments: [],
	});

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

describe("settings billing page: contract awaiting payment without a plan", () => {
	it("awaitingPayment with no plan shows the pending label and hides the zero plan amount and zero hours", async () => {
		answers(pendingWithoutPlan);
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await settle(0);
		expect(screen.getByText("支払いの待ち")).toBeInTheDocument();
		expect(screen.queryByText("0円（税込）")).toBeNull();
		expect(screen.queryByText("0 時間 / 月")).toBeNull();
	});
});
