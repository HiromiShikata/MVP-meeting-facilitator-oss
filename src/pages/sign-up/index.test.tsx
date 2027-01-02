const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { useLayoutEffect, useState } from "react";
import {
	type MockInstance,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { SignUpPage } from "./index";
import { formatSignUpVersion } from "./adapter/presentation/signUpText";
import type { SignUpStep } from "./domain/SignUp";

type Call = { method: string; path: string; body: unknown };
type Handler = (body: unknown) => Response | Promise<Response>;

const PASSWORD = "sample-password";
const ACCOUNT = {
	companyName: "Sample Corp",
	slug: "sample-corp",
	name: "Taro Yamada",
	email: "buyer@example.com",
	password: PASSWORD,
};
const VERIFICATION_ID = "verification-7f3";
const TENANT_ID = "tenant-42";
const PLAN_ID = "plan-standard-2026";
const CHECKOUT_URL = "https://checkout.stripe.test/session/cs_test_7f3";
const CODE = "482913";
const ACCOUNT_SUBMIT = "確認メールを送信";
const VERIFY_SUBMIT = "確認する";
const RESEND = "確認メールを再送";
const PAY = "Stripe で支払う";
const CONSENT = "各文書に同意します";
const RELOAD = "再読み込み";
const LOAD_ERROR =
	"料金または規約を読み込めませんでした。もう一度お試しください";
const SLUG_ERROR = "URLは英小文字・数字・ハイフンの2〜32文字で入力してください";
const PASSWORD_ERROR = "パスワードは8文字以上で入力してください";
const FIELDS_EMPTY_ERROR = "未入力の項目があります";
const EMAIL_FORMAT_ERROR = "メールアドレスの形式が正しくありません";
const TOO_MANY_MAIL_REQUESTS_TEXT =
	"確認メールの送信回数が多すぎます。しばらく時間をおいてから、もう一度お試しください";
const BACK_TO_ACCOUNT_FORM = "申込み内容を直す";
const SLUG_DUPLICATED_ERROR =
	"このURLはすでに使われています。入力し直してください";

const termsOfServiceId = "terms-v3";
const privacyPolicyId = "privacy-v2";
const commercialTransactionsId = "scta-v1";

let calls: Call[];
let handlers: Map<string, Handler>;
let redirects: string[];
let consoleSpies: MockInstance[];
let historySpies: MockInstance[];
let storageSpies: MockInstance[];

function respond(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

function termsResponse(): Response {
	return respond(200, {
		versions: [
			{
				id: commercialTransactionsId,
				kind: "specifiedCommercialTransactions",
				markdownBody: "",
				effectiveFromIso: "2026-02-01T00:00:00.000Z",
			},
			{
				id: termsOfServiceId,
				kind: "termsOfService",
				markdownBody: "",
				effectiveFromIso: "2026-04-01T00:00:00.000Z",
			},
			{
				id: privacyPolicyId,
				kind: "privacyPolicy",
				markdownBody: "",
				effectiveFromIso: "2025-12-15T00:00:00.000Z",
			},
		],
	});
}

function planResponse(): Response {
	return respond(200, {
		plan: {
			id: PLAN_ID,
			monthlyAmountIncludingTaxYen: 41800,
			monthlyAmountExcludingTaxYen: 38000,
			taxAmountYen: 3800,
			includedMeetingMinutes: 1800,
		},
	});
}

function defaultHandlers(): Map<string, Handler> {
	return new Map<string, Handler>([
		["GET /terms/current", termsResponse],
		["GET /plan", planResponse],
		["POST /sign-up/email", () => respond(200, { ok: true })],
		[
			"POST /sign-up/email/verify",
			() =>
				respond(200, { ok: true, userEmailVerificationId: VERIFICATION_ID }),
		],
		[
			"POST /sign-up/tenant",
			() => respond(200, { ok: true, tenantId: TENANT_ID }),
		],
		["POST /billing/checkout", () => respond(200, { url: CHECKOUT_URL })],
	]);
}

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

function requestCount(key: string): number {
	return calls.filter((call) => `${call.method} ${call.path}` === key).length;
}

function sentWrites(): Call[] {
	return calls.filter(
		(call) =>
			call.method === "POST" &&
			(call.path === "/sign-up/tenant" || call.path === "/billing/checkout"),
	);
}

function typeAccount(values: Partial<typeof ACCOUNT>) {
	const merged = { ...ACCOUNT, ...values };
	fireEvent.change(screen.getByLabelText("会社名"), {
		target: { value: merged.companyName },
	});
	fireEvent.change(screen.getByLabelText("URL"), {
		target: { value: merged.slug },
	});
	fireEvent.change(screen.getByLabelText("お名前"), {
		target: { value: merged.name },
	});
	fireEvent.change(screen.getByLabelText("メールアドレス"), {
		target: { value: merged.email },
	});
	fireEvent.change(screen.getByLabelText("パスワード"), {
		target: { value: merged.password },
	});
}

function submitAccount() {
	fireEvent.click(screen.getByRole("button", { name: ACCOUNT_SUBMIT }));
}

function enterCode(code: string) {
	fireEvent.change(screen.getByLabelText("確認コード"), {
		target: { value: code },
	});
	fireEvent.click(screen.getByRole("button", { name: VERIFY_SUBMIT }));
}

function tickConsent() {
	fireEvent.click(screen.getByRole("checkbox", { name: CONSENT }));
}

function pressPay() {
	fireEvent.click(screen.getByRole("button", { name: PAY }));
}

async function reachVerification() {
	typeAccount({});
	submitAccount();
	await waitFor(() => {
		expect(window.location.pathname).toBe("/verify-email");
	});
}

async function reachConfirmation() {
	await reachVerification();
	enterCode(CODE);
	await waitFor(() => {
		expect(window.location.pathname).toBe("/signup/confirm");
	});
	await screen.findByText(/41,800円/);
	tickConsent();
}

function expectNoPasswordLeak() {
	for (const store of [window.localStorage, window.sessionStorage]) {
		for (let index = 0; index < store.length; index += 1) {
			const key = store.key(index) ?? "";
			expect(key).not.toContain(PASSWORD);
			expect(store.getItem(key) ?? "").not.toContain(PASSWORD);
		}
	}
	expect(document.cookie).not.toContain(PASSWORD);
	expect(window.location.href).not.toContain(PASSWORD);
	expect(redirects.join("\n")).not.toContain(PASSWORD);
	expect(
		JSON.stringify(historySpies.map((spy) => spy.mock.calls)),
	).not.toContain(PASSWORD);
	expect(
		JSON.stringify(storageSpies.map((spy) => spy.mock.calls)),
	).not.toContain(PASSWORD);
	expect(
		JSON.stringify(consoleSpies.map((spy) => spy.mock.calls)),
	).not.toContain(PASSWORD);
}

beforeEach(() => {
	calls = [];
	handlers = defaultHandlers();
	redirects = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: string, init?: RequestInit) => {
			const method = init?.method ?? "GET";
			const path = input.replace(/^\/api/, "");
			const body =
				typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
			calls.push({ method, path, body });
			const handler = handlers.get(`${method} ${path}`);
			if (!handler) throw new Error(`unexpected request ${method} ${path}`);
			return handler(body);
		}),
	);
	const realLocation = window.location;
	vi.stubGlobal(
		"location",
		new Proxy(realLocation, {
			get(target, property) {
				const value = Reflect.get(target, property, target);
				return typeof value === "function" ? value.bind(target) : value;
			},
			set(target, property, value) {
				if (property === "href") {
					redirects.push(String(value));
					return true;
				}
				return Reflect.set(target, property, value, target);
			},
		}),
	);
	consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map(
		(method) => vi.spyOn(console, method).mockImplementation(() => undefined),
	);
	historySpies = [
		vi.spyOn(window.history, "pushState"),
		vi.spyOn(window.history, "replaceState"),
	];
	storageSpies = [
		vi.spyOn(Storage.prototype, "setItem"),
		vi.spyOn(Storage.prototype, "removeItem"),
	];
	window.history.replaceState(null, "", "/signup");
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("SignUpPage account step", () => {
	const invalidAccountRows: Array<{
		label: string;
		values: Partial<typeof ACCOUNT>;
		message: string;
	}> = [
		{
			label: "empty company",
			values: { companyName: "" },
			message: FIELDS_EMPTY_ERROR,
		},
		{
			label: "empty name",
			values: { name: "" },
			message: FIELDS_EMPTY_ERROR,
		},
		{
			label: "short password",
			values: { password: "Pw-7319" },
			message: PASSWORD_ERROR,
		},
		{
			label: "slug one character",
			values: { slug: "a" },
			message: SLUG_ERROR,
		},
		{
			label: "slug underscore",
			values: { slug: "sample_corp" },
			message: SLUG_ERROR,
		},
		{
			label: "slug uppercase",
			values: { slug: "Sample-Corp" },
			message: SLUG_ERROR,
		},
		{
			label: "slug leading hyphen",
			values: { slug: "-sample" },
			message: SLUG_ERROR,
		},
		{
			label: "slug trailing hyphen",
			values: { slug: "sample-" },
			message: SLUG_ERROR,
		},
		{
			label: "slug 33 characters",
			values: { slug: "a".repeat(33) },
			message: SLUG_ERROR,
		},
		{
			label: "address without at sign",
			values: { email: "buyer.example.com" },
			message: EMAIL_FORMAT_ERROR,
		},
		{
			label: "address without domain",
			values: { email: "buyer@" },
			message: EMAIL_FORMAT_ERROR,
		},
	];

	it.each(invalidAccountRows)(
		"blocks the mail request and says why: $label",
		async ({ values, message }) => {
			render(<SignUpHost />);
			typeAccount(values);
			submitAccount();
			const alert = await screen
				.findByRole("alert")
				.then((element) => element.textContent)
				.catch(() => null);
			expect(alert).toBe(message);
			expect(requestCount("POST /sign-up/email")).toBe(0);
			expect(window.location.pathname).toBe("/signup");
		},
	);

	it("accepts valid slugs at the rule edges and sends one mail request", async () => {
		const slugs = ["ab", "a".repeat(32)];
		const results: Array<{ slug: string; mailRequests: number; path: string }> =
			[];
		for (const slug of slugs) {
			calls = [];
			const { unmount } = render(<SignUpHost />);
			typeAccount({ slug });
			submitAccount();
			await waitFor(() => {
				expect(window.location.pathname).toBe("/verify-email");
			});
			results.push({
				slug,
				mailRequests: requestCount("POST /sign-up/email"),
				path: window.location.pathname,
			});
			unmount();
			window.history.replaceState(null, "", "/signup");
		}
		expect(results).toEqual(
			slugs.map((slug) => ({ slug, mailRequests: 1, path: "/verify-email" })),
		);
	});

	it("sends one mail request with the address and moves to verification", async () => {
		render(<SignUpHost />);
		typeAccount({});
		submitAccount();
		await waitFor(() => {
			expect(window.location.pathname).toBe("/verify-email");
		});
		expect(calls.filter((call) => call.method === "POST")).toEqual([
			{
				method: "POST",
				path: "/sign-up/email",
				body: { email: ACCOUNT.email },
			},
		]);
	});

	it("shows the refusal text when the server does not accept a new sign-up", async () => {
		handlers.set("POST /sign-up/email", () =>
			respond(403, {
				error: { message: "現在、新規のお申し込みを受け付けていません。" },
			}),
		);
		render(<SignUpHost />);
		typeAccount({});
		submitAccount();
		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toBe(
			"現在、新規のお申し込みを受け付けていません。",
		);
		expect(window.location.pathname).toBe("/signup");
	});

	it("reports a 429 from the mail request with the too-often message and stays on the account step", async () => {
		handlers.set("POST /sign-up/email", () =>
			respond(429, { error: { code: "resendTooSoon" } }),
		);
		render(<SignUpHost />);
		typeAccount({});
		submitAccount();
		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toBe(TOO_MANY_MAIL_REQUESTS_TEXT);
		expect(requestCount("POST /sign-up/email")).toBe(1);
		expect(window.location.pathname).toBe("/signup");
	});
});

describe("SignUpPage verification step", () => {
	it("shows the address the code was sent to", async () => {
		render(<SignUpHost />);
		typeAccount({});
		submitAccount();
		await waitFor(() => {
			expect(window.location.pathname).toBe("/verify-email");
		});
		expect(await screen.findByText(ACCOUNT.email)).toBeInTheDocument();
	});

	it("sends the code with the address and moves to confirmation on success", async () => {
		render(<SignUpHost />);
		await reachVerification();
		enterCode(CODE);
		await waitFor(() => {
			expect(window.location.pathname).toBe("/signup/confirm");
		});
		expect(
			calls.filter((call) => call.path === "/sign-up/email/verify"),
		).toEqual([
			{
				method: "POST",
				path: "/sign-up/email/verify",
				body: { email: ACCOUNT.email, code: CODE },
			},
		]);
	});

	it("shows its own message for each verification refusal", async () => {
		const rows: Array<{ reason: string; message: string }> = [
			{
				reason: "codeMismatch",
				message: "確認コードが違います。もう一度入力してください",
			},
			{
				reason: "codeExpired",
				message:
					"確認コードの有効期限が切れました。確認メールを再送してください",
			},
			{
				reason: "codeLocked",
				message:
					"入力の失敗が多すぎるため、このコードは使えません。確認メールを再送してください",
			},
			{
				reason: "codeUsed",
				message: "このコードは使用済みです。確認メールを再送してください",
			},
			{
				reason: "notRequested",
				message: "確認コードが送信されていません。確認メールを再送してください",
			},
		];
		const results: Array<{
			reason: string;
			alert: string | null;
			path: string;
		}> = [];
		for (const row of rows) {
			calls = [];
			handlers.set("POST /sign-up/email/verify", () =>
				respond(422, { error: { code: row.reason } }),
			);
			const { unmount } = render(<SignUpHost />);
			await reachVerification();
			enterCode(CODE);
			const alert = await screen
				.findByRole("alert")
				.then((element) => element.textContent)
				.catch(() => null);
			results.push({
				reason: row.reason,
				alert,
				path: window.location.pathname,
			});
			unmount();
			window.history.replaceState(null, "", "/signup");
		}
		expect(results).toEqual(
			rows.map((row) => ({
				reason: row.reason,
				alert: row.message,
				path: "/verify-email",
			})),
		);
	});

	it("resends the mail once and stays on verification", async () => {
		render(<SignUpHost />);
		await reachVerification();
		fireEvent.click(screen.getByRole("button", { name: RESEND }));
		await waitFor(() => {
			expect(requestCount("POST /sign-up/email")).toBe(2);
		});
		expect(calls.filter((call) => call.method === "POST")).toEqual([
			{
				method: "POST",
				path: "/sign-up/email",
				body: { email: ACCOUNT.email },
			},
			{
				method: "POST",
				path: "/sign-up/email",
				body: { email: ACCOUNT.email },
			},
		]);
		expect(window.location.pathname).toBe("/verify-email");
	});
});

describe("SignUpPage confirmation step", () => {
	it("shows all eight contract rows with the plan amounts and hours", async () => {
		render(<SignUpHost />);
		await reachConfirmation();
		for (const label of [
			"役務の内容と分量",
			"料金",
			"支払いの時期",
			"支払いの方法",
			"提供の時期",
			"契約期間と自動更新",
			"解約の方法と条件",
			"データの保持",
		]) {
			expect(screen.getByText(label)).toBeInTheDocument();
		}
		expect(screen.getByText(/30 時間/)).toBeInTheDocument();
		expect(screen.getByText(/税込 41,800円/)).toBeInTheDocument();
		expect(screen.getByText(/税抜価格 38,000円/)).toBeInTheDocument();
	});

	it("opens each document in a new tab at its own path", async () => {
		render(<SignUpHost />);
		await reachConfirmation();
		const rows = [
			{ name: "利用規約", path: "/terms" },
			{ name: "プライバシーポリシー", path: "/privacy" },
			{
				name: "特定商取引法に基づく表示",
				path: "/legal/commercial-transactions",
			},
		];
		expect(
			rows.map(({ name }) => {
				const link = screen.getByRole("link", { name });
				return {
					name,
					href: link.getAttribute("href"),
					target: link.getAttribute("target"),
				};
			}),
		).toEqual(
			rows.map(({ name, path }) => ({ name, href: path, target: "_blank" })),
		);
	});

	it("keeps the pay button disabled until consent is ticked", async () => {
		render(<SignUpHost />);
		await reachVerification();
		enterCode(CODE);
		await waitFor(() => {
			expect(window.location.pathname).toBe("/signup/confirm");
		});
		await screen.findByText(/41,800円/);
		const pay = screen.getByRole("button", { name: PAY });
		expect(pay).toBeDisabled();
		tickConsent();
		expect(pay).toBeEnabled();
	});

	it("keeps the pay button disabled while the plan is still missing", async () => {
		handlers.set("GET /plan", () => new Promise<Response>(() => undefined));
		render(<SignUpHost />);
		await reachVerification();
		enterCode(CODE);
		await waitFor(() => {
			expect(window.location.pathname).toBe("/signup/confirm");
		});
		expect(await screen.findByRole("status")).toHaveTextContent("読み込み中");
		tickConsent();
		expect(screen.getByRole("button", { name: PAY })).toBeDisabled();
	});

	it("shows a load error and a retry that loads the plan or documents", async () => {
		const rows: Array<{ label: string; key: string; failure: number }> = [
			{ label: "plan request fails", key: "GET /plan", failure: 500 },
			{
				label: "terms request not found",
				key: "GET /terms/current",
				failure: 404,
			},
		];
		const results: Array<{
			label: string;
			alertAfterFailure: string | null;
			payDisabledAfterFailure: boolean;
			payEnabledAfterRetry: boolean;
			retriedRequests: number;
		}> = [];
		for (const row of rows) {
			calls = [];
			let attempts = 0;
			const success = handlers.get(row.key);
			if (!success) throw new Error(`no handler for ${row.key}`);
			handlers.set(row.key, () => {
				attempts += 1;
				return attempts === 1
					? respond(row.failure, { error: { code: "unavailable" } })
					: success(undefined);
			});
			const { unmount } = render(<SignUpHost />);
			await reachVerification();
			enterCode(CODE);
			await waitFor(() => {
				expect(window.location.pathname).toBe("/signup/confirm");
			});
			const alert = await screen
				.findByRole("alert")
				.then((element) => element.textContent)
				.catch(() => null);
			const payDisabledAfterFailure = screen
				.getByRole("button", { name: PAY })
				.hasAttribute("disabled");
			fireEvent.click(screen.getByRole("button", { name: RELOAD }));
			await screen.findByText(/41,800円/);
			await screen.findByRole("link", { name: "利用規約" });
			tickConsent();
			results.push({
				label: row.label,
				alertAfterFailure: alert,
				payDisabledAfterFailure,
				payEnabledAfterRetry: !screen
					.getByRole("button", { name: PAY })
					.hasAttribute("disabled"),
				retriedRequests: requestCount(row.key),
			});
			unmount();
			window.history.replaceState(null, "", "/signup");
		}
		expect(results).toEqual([
			{
				label: "plan request fails",
				alertAfterFailure: LOAD_ERROR,
				payDisabledAfterFailure: true,
				payEnabledAfterRetry: true,
				retriedRequests: 2,
			},
			{
				label: "terms request not found",
				alertAfterFailure: LOAD_ERROR,
				payDisabledAfterFailure: true,
				payEnabledAfterRetry: true,
				retriedRequests: 2,
			},
		]);
	});
});

describe("SignUpPage payment", () => {
	it("creates nothing before the pay button is pressed", async () => {
		render(<SignUpHost />);
		await reachConfirmation();
		expect(sentWrites()).toEqual([]);
	});

	it("sends one tenant request with the shown document ids, then one checkout request, then leaves", async () => {
		render(<SignUpHost />);
		await reachConfirmation();
		pressPay();
		await waitFor(() => {
			expect(redirects).toEqual([CHECKOUT_URL]);
		});
		expect(
			sentWrites().map((call) =>
				call.path === "/sign-up/tenant"
					? {
							...call,
							body: {
								...(call.body as Record<string, unknown>),
								agreedTermsDocumentVersionIds: [
									...(call.body as { agreedTermsDocumentVersionIds: string[] })
										.agreedTermsDocumentVersionIds,
								].sort(),
							},
						}
					: call,
			),
		).toEqual([
			{
				method: "POST",
				path: "/sign-up/tenant",
				body: {
					userEmailVerificationId: VERIFICATION_ID,
					email: ACCOUNT.email,
					companyName: ACCOUNT.companyName,
					slug: ACCOUNT.slug,
					name: ACCOUNT.name,
					password: PASSWORD,
					agreedTermsDocumentVersionIds: [
						commercialTransactionsId,
						privacyPolicyId,
						termsOfServiceId,
					].sort(),
				},
			},
			{
				method: "POST",
				path: "/billing/checkout",
				body: { planId: PLAN_ID },
			},
		]);
	});

	it("sends each request once when the pay button is clicked twice", async () => {
		render(<SignUpHost />);
		await reachConfirmation();
		const pay = screen.getByRole("button", { name: PAY });
		fireEvent.click(pay);
		fireEvent.click(pay);
		await waitFor(() => {
			expect(redirects).toEqual([CHECKOUT_URL]);
		});
		expect(requestCount("POST /sign-up/tenant")).toBe(1);
		expect(requestCount("POST /billing/checkout")).toBe(1);
	});

	it("shows an error after a failed checkout and sends only checkout on the next press", async () => {
		let checkoutAttempts = 0;
		handlers.set("POST /billing/checkout", () => {
			checkoutAttempts += 1;
			return checkoutAttempts === 1
				? respond(500, { error: { code: "stripeUnavailable" } })
				: respond(200, { url: CHECKOUT_URL });
		});
		render(<SignUpHost />);
		await reachConfirmation();
		pressPay();
		expect(await screen.findByRole("alert")).toBeInTheDocument();
		expect(redirects).toEqual([]);
		expect(
			screen.queryByRole("link", { name: BACK_TO_ACCOUNT_FORM }),
		).not.toBeInTheDocument();
		pressPay();
		await waitFor(() => {
			expect(redirects).toEqual([CHECKOUT_URL]);
		});
		expect(requestCount("POST /sign-up/tenant")).toBe(1);
		expect(requestCount("POST /billing/checkout")).toBe(2);
	});

	it("offers a link back to the account form on a refused tenant that keeps the values", async () => {
		handlers.set("POST /sign-up/tenant", () =>
			respond(422, { error: { code: "slugDuplicated" } }),
		);
		render(<SignUpHost />);
		await reachConfirmation();
		pressPay();
		await screen.findByRole("alert");
		fireEvent.click(screen.getByRole("link", { name: BACK_TO_ACCOUNT_FORM }));
		await waitFor(() => {
			expect(window.location.pathname).toBe("/signup");
		});
		expect(screen.getByLabelText("会社名")).toHaveValue(ACCOUNT.companyName);
		expect(screen.getByLabelText("URL")).toHaveValue(ACCOUNT.slug);
		expect(screen.getByLabelText("お名前")).toHaveValue(ACCOUNT.name);
		expect(screen.getByLabelText("メールアドレス")).toHaveValue(ACCOUNT.email);
		expect(screen.getByLabelText("パスワード")).toHaveValue(PASSWORD);
		expect(requestCount("POST /sign-up/tenant")).toBe(1);
		expect(redirects).toEqual([]);
	});

	it("shows a refused tenant reason, sends no checkout, and lets the user correct the slug and go on", async () => {
		let tenantAttempts = 0;
		handlers.set("POST /sign-up/tenant", () => {
			tenantAttempts += 1;
			return tenantAttempts === 1
				? respond(422, { error: { code: "slugDuplicated" } })
				: respond(200, { ok: true, tenantId: TENANT_ID });
		});
		render(<SignUpHost />);
		await reachConfirmation();
		pressPay();
		expect(await screen.findByRole("alert")).toHaveTextContent(
			SLUG_DUPLICATED_ERROR,
		);
		expect(requestCount("POST /billing/checkout")).toBe(0);
		expect(redirects).toEqual([]);

		window.history.back();
		await waitFor(() => {
			expect(window.location.pathname).toBe("/verify-email");
		});
		window.history.back();
		await waitFor(() => {
			expect(window.location.pathname).toBe("/signup");
		});
		expect(screen.getByLabelText("会社名")).toHaveValue(ACCOUNT.companyName);
		expect(screen.getByLabelText("お名前")).toHaveValue(ACCOUNT.name);
		expect(screen.getByLabelText("メールアドレス")).toHaveValue(ACCOUNT.email);
		expect(screen.getByLabelText("パスワード")).toHaveValue(PASSWORD);

		typeAccount({ slug: "sample-corp-2" });
		submitAccount();
		await waitFor(() => {
			expect(window.location.pathname).toBe("/verify-email");
		});
		enterCode(CODE);
		await waitFor(() => {
			expect(window.location.pathname).toBe("/signup/confirm");
		});
		await screen.findByText(/41,800円/);
		tickConsent();
		pressPay();
		await waitFor(() => {
			expect(redirects).toEqual([CHECKOUT_URL]);
		});
		expect(
			sentWrites()
				.filter((call) => call.path === "/sign-up/tenant")
				.map((call) => (call.body as { slug: string }).slug),
		).toEqual([ACCOUNT.slug, "sample-corp-2"]);
		expect(requestCount("POST /billing/checkout")).toBe(1);
	});
});

describe("SignUpPage password handling", () => {
	it("keeps the password out of storage, cookies, the URL and console output at every step", async () => {
		render(<SignUpHost />);
		typeAccount({});
		expectNoPasswordLeak();
		submitAccount();
		await waitFor(() => {
			expect(window.location.pathname).toBe("/verify-email");
		});
		expectNoPasswordLeak();
		enterCode(CODE);
		await waitFor(() => {
			expect(window.location.pathname).toBe("/signup/confirm");
		});
		await screen.findByText(/41,800円/);
		tickConsent();
		expectNoPasswordLeak();
		pressPay();
		await waitFor(() => {
			expect(redirects).toEqual([CHECKOUT_URL]);
		});
		expectNoPasswordLeak();
	});
});

describe("SignUpPage titles", () => {
	it("sets the title from each screen heading", async () => {
		render(<SignUpHost />);
		await screen.findByRole("button", { name: ACCOUNT_SUBMIT });
		expect(document.title).toBe("申込み");

		await reachVerification();
		expect(document.title).toBe("メールアドレスの確認");

		enterCode(CODE);
		await waitFor(() => {
			expect(window.location.pathname).toBe("/signup/confirm");
		});
		await screen.findByText(/41,800円/);
		expect(document.title).toBe("申込みの最終確認");
	});
});

describe("SignUpPage consent gate", () => {
	it("keeps the consent checkbox disabled until the document links are shown (C1)", async () => {
		let resolveTerms: (response: Response) => void = () => undefined;
		handlers.set(
			"GET /terms/current",
			() =>
				new Promise<Response>((resolve) => {
					resolveTerms = resolve;
				}),
		);
		render(<SignUpHost />);
		await reachVerification();
		enterCode(CODE);
		await waitFor(() => {
			expect(window.location.pathname).toBe("/signup/confirm");
		});
		await screen.findByText(/41,800円/);
		const consent = screen.getByRole("checkbox", { name: CONSENT });
		expect(consent).toBeDisabled();
		expect(screen.queryByRole("link", { name: "利用規約" })).toBeNull();
		tickConsent();
		expect(consent).not.toBeChecked();

		await act(async () => {
			resolveTerms(termsResponse());
		});
		const terms = await screen.findByRole("link", { name: "利用規約" });
		expect(terms.closest("p")?.textContent ?? "").toContain(
			formatSignUpVersion("2026-04-01T00:00:00.000Z"),
		);
		expect(consent).toBeEnabled();
		tickConsent();
		expect(consent).toBeChecked();
	});

	it("keeps the consent checkbox unticked and disabled when the documents fail to load (C2)", async () => {
		handlers.set("GET /terms/current", () =>
			respond(500, { error: { code: "unavailable" } }),
		);
		render(<SignUpHost />);
		await reachVerification();
		enterCode(CODE);
		await waitFor(() => {
			expect(window.location.pathname).toBe("/signup/confirm");
		});
		expect(await screen.findByRole("alert")).toHaveTextContent(LOAD_ERROR);
		const consent = screen.getByRole("checkbox", { name: CONSENT });
		expect(consent).toBeDisabled();
		tickConsent();
		expect(consent).not.toBeChecked();
	});

	it("lets the consent checkbox be ticked once the documents are loaded at first render (C3)", async () => {
		render(<SignUpHost />);
		await reachConfirmation();
		const consent = screen.getByRole("checkbox", { name: CONSENT });
		expect(consent).toBeEnabled();
		expect(consent).toBeChecked();
	});
});
