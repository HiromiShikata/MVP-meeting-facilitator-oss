const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import {
	configure,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SettingsBillingPage from "./index";

configure({ asyncUtilTimeout: 10000 });

type Route = (init: RequestInit | undefined) => Response | Promise<Response>;

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const stubRoutes = (routes: Record<string, Route>) => {
	const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
		const key = `${init?.method ?? "GET"} ${String(input)}`;
		const route = routes[key];
		if (route === undefined)
			return Promise.reject(new Error(`unexpected request ${key}`));
		return Promise.resolve(route(init));
	});
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
};

const sentRequests = (fetchMock: ReturnType<typeof vi.fn>) =>
	fetchMock.mock.calls.map(([input, init]) => ({
		method: (init as RequestInit | undefined)?.method ?? "GET",
		path: String(input),
		body: (init as RequestInit | undefined)?.body ?? null,
	}));

const contract = (overrides: Record<string, unknown> = {}) => ({
	status: "active",
	planId: "plan-standard",
	currentPeriodStartIso: "2026-12-01T15:00:00Z",
	currentPeriodEndIso: "2027-01-31T14:59:59Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	includedMeetingMinutes: 1500,
	usedMeetingMinutes: 600,
	remainingMeetingMinutes: 900,
	monthlyAmountIncludingTaxYen: 44000,
	monthlyAmountExcludingTaxYen: 40000,
	...overrides,
});

const billingWith = (value: ReturnType<typeof contract> | null) =>
	json({ contract: value, payments: [] });

const actionNamesOnScreen = () =>
	[...screen.queryAllByRole("button"), ...screen.queryAllByRole("link")]
		.map((element) => element.textContent ?? "")
		.sort();

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("settings billing page: status, badge and offered actions", () => {
	const rows = [
		{
			status: "active",
			badge: "契約中",
			offered: ["支払い方法・領収書", "解約する"],
		},
		{
			status: "cancelScheduled",
			badge: "期間末で終了予定",
			offered: ["支払い方法・領収書", "解約を取り消す"],
		},
		{
			status: "paymentFailed",
			badge: "支払い失敗",
			offered: ["支払い方法・領収書", "解約する", "解約を取り消す"],
		},
		{
			status: "awaitingPayment",
			badge: "支払いの待ち",
			offered: ["Stripe で支払う"],
		},
		{
			status: "ended",
			badge: "契約終了",
			offered: ["データをエクスポート", "再契約する"],
		},
	];

	it.each(rows)(
		"$status shows the badge $badge and offers exactly $offered",
		async ({ status, badge, offered }) => {
			stubRoutes({
				"GET /api/billing": () => billingWith(contract({ status })),
			});
			render(<SettingsBillingPage tenantSlug="kakuu" />);
			await screen.findByText(badge);
			expect(actionNamesOnScreen()).toEqual([...offered].sort());
		},
	);

	it("shows no contract data and offers nothing when there is no contract", async () => {
		stubRoutes({
			"GET /api/billing": () => billingWith(null),
		});
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await screen.findByText("契約はありません");
		expect(actionNamesOnScreen()).toEqual([]);
		expect(screen.queryByText("契約と支払い", { exact: false })).toBeTruthy();
	});

	it("shows the end of use for a cancelScheduled contract", async () => {
		stubRoutes({
			"GET /api/billing": () =>
				billingWith(contract({ status: "cancelScheduled" })),
		});
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await screen.findByText("利用終了日");
		expect(screen.getByText("2027年1月31日")).toBeInTheDocument();
	});

	it("shows the deletion date for an ended contract", async () => {
		stubRoutes({
			"GET /api/billing": () =>
				billingWith(
					contract({
						status: "ended",
						deletionScheduledAtIso: "2027-04-30T15:00:00Z",
					}),
				),
		});
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await screen.findByText("データ削除予定");
		expect(screen.getByText("2027年5月1日")).toBeInTheDocument();
	});

	it("sets the billing screen title from its heading", async () => {
		stubRoutes({
			"GET /api/billing": () => billingWith(contract()),
		});
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await screen.findByText("契約中");
		expect(document.title).toBe("契約と支払い");
	});
});

describe("settings billing page: contract figures from the response", () => {
	it("shows the amounts, included hours and period from the response", async () => {
		stubRoutes({
			"GET /api/billing": () => billingWith(contract()),
		});
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await screen.findByText("44,000円（税込）");
		expect(screen.getByText("40,000円")).toBeInTheDocument();
		expect(screen.getByText("25 時間 / 月")).toBeInTheDocument();
		expect(
			screen.getByText("2026年12月2日〜2027年1月31日"),
		).toBeInTheDocument();
	});

	it.each([
		{
			usedMeetingMinutes: 600,
			remainingMeetingMinutes: 900,
			valueText: "10 / 25 時間",
			remainingText: "残り 15 時間",
		},
		{
			usedMeetingMinutes: 1800,
			remainingMeetingMinutes: 0,
			valueText: "30 / 25 時間",
			remainingText: "残り 0 時間",
		},
	])(
		"used $usedMeetingMinutes minutes with $remainingMeetingMinutes remaining shows $remainingText",
		async ({
			usedMeetingMinutes,
			remainingMeetingMinutes,
			valueText,
			remainingText,
		}) => {
			stubRoutes({
				"GET /api/billing": () =>
					billingWith(
						contract({ usedMeetingMinutes, remainingMeetingMinutes }),
					),
			});
			render(<SettingsBillingPage tenantSlug="kakuu" />);
			await screen.findByText(valueText);
			expect(screen.getByText(remainingText)).toBeInTheDocument();
		},
	);

	it("lists payments newest first with their result and amount", async () => {
		stubRoutes({
			"GET /api/billing": () =>
				json({
					contract: contract(),
					payments: [
						{
							stripeInvoiceId: "in_older",
							result: "succeeded",
							amountIncludingTaxYen: 44000,
							occurredAtIso: "2026-12-05T03:00:00Z",
						},
						{
							stripeInvoiceId: "in_newer",
							result: "failed",
							amountIncludingTaxYen: 44000,
							occurredAtIso: "2027-01-05T03:00:00Z",
						},
					],
				}),
		});
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await screen.findByText("支払い履歴");
		const rows = screen
			.getAllByRole("row")
			.slice(1)
			.map((row) => row.textContent);
		expect(rows).toEqual([
			"2027/01/05 12:00" + "44,000円" + "失敗",
			"2026/12/05 12:00" + "44,000円" + "成功",
		]);
	});
});

describe("settings billing page: cancel", () => {
	it("opens the confirmation without sending a request, and going back sends nothing", async () => {
		const fetchMock = stubRoutes({
			"GET /api/billing": () => billingWith(contract()),
		});
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await screen.findByText("契約中");
		fireEvent.click(screen.getByRole("button", { name: "解約する" }));
		const dialog = await screen.findByRole("dialog");
		expect(dialog).toHaveTextContent("契約を解約しますか");
		expect(dialog).toHaveTextContent("2027年1月31日まで");
		expect(dialog).toHaveTextContent("利用終了の90日後");
		expect(sentRequests(fetchMock)).toEqual([
			{ method: "GET", path: "/api/billing", body: null },
		]);

		fireEvent.click(screen.getByRole("button", { name: "戻る" }));
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
		expect(sentRequests(fetchMock)).toEqual([
			{ method: "GET", path: "/api/billing", body: null },
		]);
	});

	it("sends one cancel request on a double click and then shows the scheduled end", async () => {
		let cancelled = false;
		const fetchMock = stubRoutes({
			"GET /api/billing": () =>
				billingWith(
					contract({ status: cancelled ? "cancelScheduled" : "active" }),
				),
			"POST /api/billing/cancel": () => {
				cancelled = true;
				return json({ status: "cancelScheduled" });
			},
		});
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await screen.findByText("契約中");
		fireEvent.click(screen.getByRole("button", { name: "解約する" }));
		const confirm = await screen.findByRole("button", { name: "解約を確定" });
		fireEvent.click(confirm);
		fireEvent.click(confirm);
		await screen.findByText("期間末で終了予定");
		expect(sentRequests(fetchMock)).toEqual([
			{ method: "GET", path: "/api/billing", body: null },
			{ method: "POST", path: "/api/billing/cancel", body: null },
			{ method: "GET", path: "/api/billing", body: null },
		]);
		expect(screen.getByText("利用終了日")).toBeInTheDocument();
	});

	it("shows an error and keeps the active state when the cancel request is refused", async () => {
		const fetchMock = stubRoutes({
			"GET /api/billing": () => billingWith(contract()),
			"POST /api/billing/cancel": () =>
				json({ error: { code: "contractNotCancellable" } }, 409),
		});
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await screen.findByText("契約中");
		fireEvent.click(screen.getByRole("button", { name: "解約する" }));
		fireEvent.click(await screen.findByRole("button", { name: "解約を確定" }));
		expect(
			await screen.findByText("この契約は解約できません"),
		).toBeInTheDocument();
		expect(screen.getByText("契約中")).toBeInTheDocument();
		expect(actionNamesOnScreen()).toEqual(
			["支払い方法・領収書", "解約する"].sort(),
		);
		expect(sentRequests(fetchMock)).toEqual([
			{ method: "GET", path: "/api/billing", body: null },
			{ method: "POST", path: "/api/billing/cancel", body: null },
		]);
	});
});

describe("settings billing page: withdraw cancel", () => {
	it("sends one withdraw request on a double click and then shows the active state", async () => {
		let withdrawn = false;
		const fetchMock = stubRoutes({
			"GET /api/billing": () =>
				billingWith(
					contract({ status: withdrawn ? "active" : "cancelScheduled" }),
				),
			"POST /api/billing/cancel/withdraw": () => {
				withdrawn = true;
				return json({ status: "active" });
			},
		});
		render(<SettingsBillingPage tenantSlug="kakuu" />);
		await screen.findByText("期間末で終了予定");
		const withdraw = screen.getByRole("button", { name: "解約を取り消す" });
		fireEvent.click(withdraw);
		fireEvent.click(withdraw);
		await screen.findByText("契約中");
		expect(actionNamesOnScreen()).toEqual(
			["支払い方法・領収書", "解約する"].sort(),
		);
		expect(sentRequests(fetchMock)).toEqual([
			{ method: "GET", path: "/api/billing", body: null },
			{ method: "POST", path: "/api/billing/cancel/withdraw", body: null },
			{ method: "GET", path: "/api/billing", body: null },
		]);
	});
});

describe("settings billing page: leaving for the server address", () => {
	it.each([
		{
			status: "active",
			button: "支払い方法・領収書",
			request: { method: "POST", path: "/api/billing/portal", body: null },
			url: "https://billing.example.test/portal/session-1",
		},
		{
			status: "awaitingPayment",
			button: "Stripe で支払う",
			request: {
				method: "POST",
				path: "/api/billing/checkout",
				body: JSON.stringify({ planId: "plan-standard" }),
			},
			url: "https://billing.example.test/checkout/session-2",
		},
	])(
		"$status sends $request.path and leaves for the returned address",
		async ({ status, button, request, url }) => {
			const assign = vi.fn();
			vi.stubGlobal("location", { assign });
			const fetchMock = stubRoutes({
				"GET /api/billing": () => billingWith(contract({ status })),
				"POST /api/billing/portal": () => json({ url }),
				"POST /api/billing/checkout": () => json({ url }),
			});
			render(<SettingsBillingPage tenantSlug="kakuu" />);
			await screen.findByRole("button", { name: button });
			fireEvent.click(screen.getByRole("button", { name: button }));
			await waitFor(() => expect(assign).toHaveBeenCalledWith(url));
			expect(sentRequests(fetchMock)).toEqual([
				{ method: "GET", path: "/api/billing", body: null },
				request,
			]);
		},
	);
});

describe("settings billing page: loading failures", () => {
	it.each([
		{
			status: 401,
			body: { error: { code: "invalidCredentials" } },
			message: "ログインし直してください",
		},
		{
			status: 403,
			body: { error: { code: "forbidden" } },
			message: "この操作の権限がありません",
		},
		{ status: 500, body: {}, message: "サーバーエラー（500）" },
	])(
		"status $status shows '$message' and no contract data",
		async ({ status, body, message }) => {
			stubRoutes({
				"GET /api/billing": () => json(body, status),
			});
			render(<SettingsBillingPage tenantSlug="kakuu" />);
			expect(await screen.findByText(message)).toBeInTheDocument();
			expect(screen.queryByText("契約中")).not.toBeInTheDocument();
			expect(screen.queryByText("契約はありません")).not.toBeInTheDocument();
			expect(screen.queryByText("支払い履歴")).not.toBeInTheDocument();
			expect(actionNamesOnScreen()).toEqual(["再試行"]);
		},
	);
});
