import {
	configure,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey } from "../../domain/entity/Permission";
import type { TenantAccessStop } from "../../domain/entity/TenantAccessStop";
import TenantAccessStoppedPage from "./index";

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
	usedMeetingMinutes: 0,
	remainingMeetingMinutes: 1500,
	monthlyAmountIncludingTaxYen: 44000,
	monthlyAmountExcludingTaxYen: 40000,
	...overrides,
});

const CHILDREN_TEXT = "テナントの画面";
const PAYMENT_STOP_HEADING = "お支払いを確認できません";
const ENDED_HEADING = "契約期間が終了しました";
const MANAGE_PERMISSION_CONTACT = "「契約と支払いを管理する」権限のある担当者";

const MANAGER: readonly PermissionKey[] = ["manageContract"];
const VIEWER: readonly PermissionKey[] = ["viewMeetingRecords"];

const paymentFailedStop: TenantAccessStop = {
	kind: "paymentFailed",
	deletionScheduledAtIso: null,
};
const endedStop: TenantAccessStop = {
	kind: "ended",
	deletionScheduledAtIso: "2027-02-01T00:00:00.000Z",
};

const renderPage = (
	stop: TenantAccessStop | null,
	permissions: readonly PermissionKey[],
) =>
	render(
		<TenantAccessStoppedPage
			tenantName="架空商事株式会社"
			tenantSlug="kakuu"
			permissions={permissions}
			stop={stop}
		>
			<p>{CHILDREN_TEXT}</p>
		</TenantAccessStoppedPage>,
	);

const billingOk = (value: ReturnType<typeof contract> | null) => () =>
	json({ contract: value, payments: [] });

const forbiddenBilling = () => json({ error: { code: "forbidden" } }, 403);

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("tenant access stopped page for a tenant that is not stopped", () => {
	it.each([
		{ label: "an active tenant", permissions: MANAGER },
		{ label: "an active tenant", permissions: VIEWER },
		{ label: "a tenant with no contract", permissions: [] },
	])(
		"shows the children with $label and asks for no billing state",
		async ({ permissions }) => {
			const fetchMock = stubRoutes({});
			renderPage(null, permissions);
			expect(screen.getByText(CHILDREN_TEXT)).toBeInTheDocument();
			expect(screen.queryByText(PAYMENT_STOP_HEADING)).not.toBeInTheDocument();
			expect(screen.queryByText(ENDED_HEADING)).not.toBeInTheDocument();
			await waitFor(() => expect(sentRequests(fetchMock)).toEqual([]));
		},
	);
});

describe("tenant access stopped page for a user with manageContract", () => {
	it.each([
		{
			label: "a paymentFailed tenant",
			stop: paymentFailedStop,
			contract: contract({ status: "paymentFailed" }),
			shown: PAYMENT_STOP_HEADING,
			action: "お支払い方法を確認",
			request: { method: "POST", path: "/api/billing/portal", body: null },
			url: "https://billing.example.test/portal",
		},
		{
			label:
				"an awaitingPayment tenant, which the session reports as paymentFailed",
			stop: paymentFailedStop,
			contract: contract({ status: "awaitingPayment" }),
			shown: PAYMENT_STOP_HEADING,
			action: "お支払い方法を確認",
			request: {
				method: "POST",
				path: "/api/billing/checkout",
				body: JSON.stringify({ planId: "plan-standard" }),
			},
			url: "https://billing.example.test/checkout",
		},
		{
			label: "an ended tenant",
			stop: endedStop,
			contract: contract({ status: "ended" }),
			shown: ENDED_HEADING,
			action: "再契約する",
			request: {
				method: "POST",
				path: "/api/billing/checkout",
				body: JSON.stringify({ planId: "plan-standard" }),
			},
			url: "https://billing.example.test/checkout",
		},
	])(
		"shows the stop screen with the way to pay for $label and leaves for the returned address",
		async ({ stop, contract: value, shown, action, request, url }) => {
			const assign = vi.fn();
			vi.stubGlobal("location", { assign });
			const fetchMock = stubRoutes({
				"GET /api/billing": billingOk(value),
				"POST /api/billing/portal": () =>
					json({ url: "https://billing.example.test/portal" }),
				"POST /api/billing/checkout": () =>
					json({ url: "https://billing.example.test/checkout" }),
			});
			renderPage(stop, MANAGER);
			expect(await screen.findByText(shown)).toBeInTheDocument();
			expect(screen.queryByText(CHILDREN_TEXT)).not.toBeInTheDocument();
			expect(
				screen.queryByText(MANAGE_PERMISSION_CONTACT),
			).not.toBeInTheDocument();
			fireEvent.click(screen.getByRole("button", { name: action }));
			await waitFor(() => expect(assign).toHaveBeenCalledWith(url));
			expect(sentRequests(fetchMock)).toEqual([
				{ method: "GET", path: "/api/billing", body: null },
				request,
			]);
		},
	);

	it("links an ended tenant to its data export page", async () => {
		stubRoutes({
			"GET /api/billing": billingOk(contract({ status: "ended" })),
		});
		renderPage(endedStop, MANAGER);
		expect(
			await screen.findByRole("link", { name: "データをエクスポート" }),
		).toHaveAttribute("href", "/kakuu/settings/data-export");
	});
});

describe("tenant access stopped page for a user without manageContract", () => {
	it.each([
		{
			label: "a paymentFailed tenant",
			stop: paymentFailedStop,
			shown: PAYMENT_STOP_HEADING,
			contactLabel: "お支払いの依頼先",
		},
		{
			label:
				"an awaitingPayment tenant, which the session reports as paymentFailed",
			stop: paymentFailedStop,
			shown: PAYMENT_STOP_HEADING,
			contactLabel: "お支払いの依頼先",
		},
		{
			label: "an ended tenant",
			stop: endedStop,
			shown: ENDED_HEADING,
			contactLabel: "再契約の依頼先",
		},
	])(
		"shows the stop screen for $label, names the person to ask and offers no payment button",
		async ({ stop, shown, contactLabel }) => {
			const fetchMock = stubRoutes({});
			renderPage(stop, VIEWER);
			expect(await screen.findByText(shown)).toBeInTheDocument();
			expect(screen.getByText(contactLabel)).toBeInTheDocument();
			expect(screen.getByText(MANAGE_PERMISSION_CONTACT)).toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: "お支払い方法を確認" }),
			).not.toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: "再契約する" }),
			).not.toBeInTheDocument();
			expect(screen.queryByText(CHILDREN_TEXT)).not.toBeInTheDocument();
			expect(sentRequests(fetchMock)).toEqual([]);
		},
	);
});

describe("tenant access stopped page when the billing state cannot be loaded", () => {
	it.each([
		{
			label: "billing 500",
			billing: (): Response => json({}, 500),
			message: "サーバーエラー（500）",
		},
		{
			label: "billing 401",
			billing: (): Response =>
				json({ error: { code: "invalidCredentials" } }, 401),
			message: "ログインし直してください",
		},
		{
			label: "billing 403",
			billing: forbiddenBilling,
			message: "この操作の権限がありません",
		},
	])(
		"shows '$message' and no tenant content for a stopped tenant with $label",
		async ({ billing, message }) => {
			stubRoutes({ "GET /api/billing": billing });
			renderPage(paymentFailedStop, MANAGER);
			expect(await screen.findByText(message)).toBeInTheDocument();
			expect(screen.queryByText(CHILDREN_TEXT)).not.toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: "お支払い方法を確認" }),
			).not.toBeInTheDocument();
		},
	);

	it("shows an error and no tenant content when billing fails to send", async () => {
		stubRoutes({
			"GET /api/billing": () => Promise.reject(new TypeError("network down")),
		});
		renderPage(endedStop, MANAGER);
		expect(await screen.findByText("通信できませんでした")).toBeInTheDocument();
		expect(screen.queryByText(CHILDREN_TEXT)).not.toBeInTheDocument();
	});
});

describe("tenant access stopped page when a payment is being confirmed", () => {
	it("opens the billing page's payment confirmation when the server reports the checkout is paid and awaiting its webhook", async () => {
		const assign = vi.fn();
		vi.stubGlobal("location", { assign });
		stubRoutes({
			"GET /api/billing": billingOk(contract({ status: "awaitingPayment" })),
			"POST /api/billing/checkout": () =>
				json({ error: { code: "checkoutPaymentConfirming" } }, 409),
		});
		renderPage(
			{ kind: "paymentFailed", deletionScheduledAtIso: null },
			MANAGER,
		);
		fireEvent.click(
			await screen.findByRole("button", { name: "お支払い方法を確認" }),
		);
		await waitFor(() =>
			expect(assign).toHaveBeenCalledWith(
				"/kakuu/settings/billing?checkout=success",
			),
		);
	});

	it("tells the user the checkout is being prepared when the server has a reservation without a session yet", async () => {
		stubRoutes({
			"GET /api/billing": billingOk(contract({ status: "awaitingPayment" })),
			"POST /api/billing/checkout": () =>
				json({ error: { code: "checkoutInProgress" } }, 409),
		});
		renderPage(
			{ kind: "paymentFailed", deletionScheduledAtIso: null },
			MANAGER,
		);
		fireEvent.click(
			await screen.findByRole("button", { name: "お支払い方法を確認" }),
		);
		expect(
			await screen.findByText(
				"お支払いの手続きを準備中です。しばらくしてから、もう一度お試しください",
			),
		).toBeInTheDocument();
	});
});
