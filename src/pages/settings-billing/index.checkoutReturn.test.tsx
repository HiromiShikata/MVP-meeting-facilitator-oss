import { act, fireEvent, render, screen } from "@testing-library/react";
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

const billingRequestCount = (fetchMock: ReturnType<typeof answers>) =>
	fetchMock.mock.calls.length;

const settle = (ms: number) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});

const returnedFrom = (search: string) => {
	window.history.replaceState({}, "", `/kakuu/settings/billing${search}`);
};

const payButtonShown = () =>
	screen.queryByRole("button", { name: "Stripe で支払う" }) !== null;

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	returnedFrom("");
});

describe("settings billing page: returning from checkout=success", () => {
	it.each([{ status: "awaitingPayment", badge: "支払いの待ち" }])(
		"$status shows the confirming state with no pay button, then polls every 3 seconds until active",
		async ({ status }) => {
			returnedFrom("?checkout=success");
			const sessionChanged = vi.fn();
			window.addEventListener("facilitator:session-changed", sessionChanged);
			const fetchMock = answers(
				() => billingWith(status),
				() => billingWith(status),
				() => billingWith("active"),
			);
			render(<SettingsBillingPage tenantSlug="kakuu" />);
			await settle(0);
			expect(screen.getByText("お支払いを確認しています")).toBeInTheDocument();
			expect(payButtonShown()).toBe(false);
			expect(billingRequestCount(fetchMock)).toBe(1);

			await settle(3000);
			expect(billingRequestCount(fetchMock)).toBe(2);
			expect(screen.getByText("お支払いを確認しています")).toBeInTheDocument();
			expect(payButtonShown()).toBe(false);

			await settle(3000);
			expect(billingRequestCount(fetchMock)).toBe(3);
			expect(screen.queryByText("お支払いを確認しています")).toBeNull();
			expect(screen.getByText("契約中")).toBeInTheDocument();
			expect(payButtonShown()).toBe(false);
			expect(window.location.search).toBe("");
			expect(sessionChanged).toHaveBeenCalledTimes(1);
			window.removeEventListener("facilitator:session-changed", sessionChanged);

			await settle(30000);
			expect(billingRequestCount(fetchMock)).toBe(3);
		},
	);

	it("paymentFailed shows the contract content and the status badge at once, with no confirming state and no pay button", async () => {
		returnedFrom("?checkout=success");
		answers(() => billingWith("paymentFailed"));
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await settle(0);
		expect(screen.queryByText("お支払いを確認しています")).toBeNull();
		expect(screen.getByText("支払い失敗")).toBeInTheDocument();
		expect(payButtonShown()).toBe(false);
	});

	it("keeps asking after an error in between and becomes active on the third answer", async () => {
		returnedFrom("?checkout=success");
		const fetchMock = answers(
			() => billingWith("awaitingPayment"),
			() => json({ error: { code: "internalError" } }, 500),
			() => billingWith("active"),
		);
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await settle(0);
		await settle(3000);
		expect(billingRequestCount(fetchMock)).toBe(2);
		expect(screen.getByText("お支払いを確認しています")).toBeInTheDocument();
		await settle(3000);
		expect(billingRequestCount(fetchMock)).toBe(3);
		expect(screen.getByText("契約中")).toBeInTheDocument();
		expect(window.location.search).toBe("");
	});

	it("says confirmation is taking longer after two minutes, offers a check-again button and no checkout", async () => {
		returnedFrom("?checkout=success");
		const fetchMock = answers(() => billingWith("awaitingPayment"));
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await settle(120000);
		expect(screen.getByText("確認に時間がかかっています")).toBeInTheDocument();
		expect(payButtonShown()).toBe(false);
		expect(screen.queryByRole("button", { name: "再契約する" })).toBeNull();
		const requestsAtLimit = billingRequestCount(fetchMock);

		await settle(60000);
		expect(billingRequestCount(fetchMock)).toBe(requestsAtLimit);

		fireEvent.click(screen.getByRole("button", { name: "再確認" }));
		await settle(0);
		expect(billingRequestCount(fetchMock)).toBe(requestsAtLimit + 1);
		expect(screen.getByText("確認に時間がかかっています")).toBeInTheDocument();
		expect(payButtonShown()).toBe(false);
		expect(
			fetchMock.mock.calls.every(([, init]) => init?.method === undefined),
		).toBe(true);
	});

	it("stops asking when the page is left", async () => {
		returnedFrom("?checkout=success");
		const fetchMock = answers(() => billingWith("awaitingPayment"));
		const { unmount } = render(<SettingsBillingPage tenantSlug="kakuu" />);
		await settle(0);
		expect(billingRequestCount(fetchMock)).toBe(1);
		unmount();
		await settle(30000);
		expect(billingRequestCount(fetchMock)).toBe(1);
	});

	it("shows the pay button and asks only once for checkout=cancel", async () => {
		returnedFrom("?checkout=cancel");
		const fetchMock = answers(() => billingWith("awaitingPayment"));
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await settle(0);
		expect(
			screen.getByRole("button", { name: "Stripe で支払う" }),
		).toBeInTheDocument();
		await settle(30000);
		expect(billingRequestCount(fetchMock)).toBe(1);
	});
});
