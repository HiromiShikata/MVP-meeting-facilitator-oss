const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PricingPage } from "./index";

const PRODUCT_NAME = "MVP 会議ファシリテーター";

const planResponse = (amounts: {
	including: number;
	excluding: number;
	tax: number;
	minutes: number;
}) =>
	new Response(
		JSON.stringify({
			plan: {
				id: "plan-monthly",
				monthlyAmountIncludingTaxYen: amounts.including,
				monthlyAmountExcludingTaxYen: amounts.excluding,
				taxAmountYen: amounts.tax,
				includedMeetingMinutes: amounts.minutes,
			},
		}),
		{ status: 200 },
	);

const stubPlanFetch = (respond: () => Promise<Response>) => {
	const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
		respond(),
	);
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
};

const requestsOf = (fetchMock: ReturnType<typeof stubPlanFetch>) =>
	fetchMock.mock.calls.map(([input, init]) => ({
		method: init?.method ?? "GET",
		path: new URL(String(input), "http://localhost").pathname,
	}));

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("pricing page plan amounts", () => {
	const cases = [
		{
			including: 54780,
			excluding: 49800,
			tax: 4980,
			minutes: 2550,
			includingText: "54,780円",
			excludingText: /税抜価格\s*49,800円/,
			hoursText: /42\.5\s*時間/,
		},
		{
			including: 9876,
			excluding: 8978,
			tax: 898,
			minutes: 90,
			includingText: "9,876円",
			excludingText: /税抜価格\s*8,978円/,
			hoursText: /1\.5\s*時間/,
		},
	];

	it.each(cases)(
		"shows amounts and hours from the response for $including",
		async (amounts) => {
			stubPlanFetch(() =>
				Promise.resolve(
					planResponse({
						including: amounts.including,
						excluding: amounts.excluding,
						tax: amounts.tax,
						minutes: amounts.minutes,
					}),
				),
			);
			render(<PricingPage productName={PRODUCT_NAME} />);
			expect(
				await screen.findByText(amounts.includingText),
			).toBeInTheDocument();
			expect(screen.getByText(amounts.excludingText)).toBeInTheDocument();
			expect(screen.getByText(amounts.hoursText)).toBeInTheDocument();
		},
	);
});

describe("pricing page title", () => {
	it("sets the title from the screen heading", async () => {
		stubPlanFetch(() =>
			Promise.resolve(
				planResponse({
					including: 54780,
					excluding: 49800,
					tax: 4980,
					minutes: 2550,
				}),
			),
		);
		render(<PricingPage productName={PRODUCT_NAME} />);
		await screen.findByText("54,780円");
		expect(document.title).toBe("料金");
	});
});

describe("pricing page plan details", () => {
	it("shows the unlimited users row, the feature row and the sign-up and legal links", async () => {
		stubPlanFetch(() =>
			Promise.resolve(
				planResponse({
					including: 54780,
					excluding: 49800,
					tax: 4980,
					minutes: 2550,
				}),
			),
		);
		render(<PricingPage productName={PRODUCT_NAME} />);
		await screen.findByText("54,780円");
		expect(screen.getByText("上限なし")).toBeInTheDocument();
		expect(screen.getByText("機能")).toBeInTheDocument();
		expect(screen.getByText(/SSO/)).toBeInTheDocument();
	});

	const linkCases = [
		{ name: "申込む", href: "/signup" },
		{ name: "利用規約", href: "/terms" },
		{ name: "プライバシーポリシー", href: "/privacy" },
		{
			name: "特定商取引法に基づく表示",
			href: "/legal/commercial-transactions",
		},
	];

	it("links the sign-up control and the legal documents to their paths", async () => {
		stubPlanFetch(() =>
			Promise.resolve(
				planResponse({
					including: 54780,
					excluding: 49800,
					tax: 4980,
					minutes: 2550,
				}),
			),
		);
		render(<PricingPage productName={PRODUCT_NAME} />);
		await screen.findByText("54,780円");
		for (const { name, href } of linkCases) {
			expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
		}
	});

	it("requests the plan once with GET", async () => {
		const fetchMock = stubPlanFetch(() =>
			Promise.resolve(
				planResponse({
					including: 54780,
					excluding: 49800,
					tax: 4980,
					minutes: 2550,
				}),
			),
		);
		render(<PricingPage productName={PRODUCT_NAME} />);
		await screen.findByText("54,780円");
		expect(requestsOf(fetchMock)).toEqual([
			{ method: "GET", path: "/api/plan" },
		]);
	});
});

describe("pricing page states", () => {
	it("shows no price while the plan is loading", () => {
		stubPlanFetch(() => new Promise<Response>(() => {}));
		render(<PricingPage productName={PRODUCT_NAME} />);
		expect(screen.queryByText(/円/)).not.toBeInTheDocument();
		expect(screen.getByRole("status")).toBeInTheDocument();
	});

	it("says sign-up is not open on 404 and offers no sign-up control", async () => {
		const fetchMock = stubPlanFetch(() =>
			Promise.resolve(new Response("{}", { status: 404 })),
		);
		render(<PricingPage productName={PRODUCT_NAME} />);
		expect(await screen.findByText(/受け付けていません/)).toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: "申込む" }),
		).not.toBeInTheDocument();
		expect(screen.queryByText(/円/)).not.toBeInTheDocument();
		expect(requestsOf(fetchMock)).toEqual([
			{ method: "GET", path: "/api/plan" },
		]);
	});

	const errorCases: Array<{
		label: string;
		respond: () => Promise<Response>;
	}> = [
		{
			label: "500",
			respond: () => Promise.resolve(new Response("{}", { status: 500 })),
		},
		{
			label: "503",
			respond: () => Promise.resolve(new Response("{}", { status: 503 })),
		},
		{
			label: "network failure",
			respond: () => Promise.reject(new TypeError("Failed to fetch")),
		},
	];

	for (const { label, respond } of errorCases) {
		it(`shows an error and no price on ${label}`, async () => {
			stubPlanFetch(respond);
			render(<PricingPage productName={PRODUCT_NAME} />);
			expect(await screen.findByRole("alert")).toBeInTheDocument();
			expect(screen.queryByText(/円/)).not.toBeInTheDocument();
		});
	}
});
