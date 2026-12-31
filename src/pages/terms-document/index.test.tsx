const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TermsDocumentKind } from "../../domain/entity/TermsDocument";
import { TermsDocumentPage } from "./index";

const PRODUCT_NAME = "MVP 会議ファシリテーター";

const KIND_CASES: Array<{
	kind: TermsDocumentKind;
	title: string;
	body: string;
}> = [
	{
		kind: "termsOfService",
		title: "利用規約",
		body: "利用規約の本文を示します",
	},
	{
		kind: "privacyPolicy",
		title: "プライバシーポリシー",
		body: "個人情報の扱いを示します",
	},
	{
		kind: "specifiedCommercialTransactions",
		title: "特定商取引法に基づく表示",
		body: "販売事業者の情報を示します",
	},
];

const versionOf = (kind: TermsDocumentKind, markdownBody: string) => ({
	id: `version-${kind}`,
	kind,
	markdownBody,
	effectiveFromIso: "2026-12-31T14:59:59Z",
});

const allVersions = () =>
	KIND_CASES.map(({ kind, body }) => versionOf(kind, body));

const stubTermsFetch = (respond: () => Promise<Response>) => {
	const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
		respond(),
	);
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
};

const jsonResponse = (body: unknown, status = 200) =>
	Promise.resolve(new Response(JSON.stringify(body), { status }));

const requestsOf = (fetchMock: ReturnType<typeof stubTermsFetch>) =>
	fetchMock.mock.calls.map(([input, init]) => ({
		method: init?.method ?? "GET",
		path: new URL(String(input), "http://localhost").pathname,
	}));

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("terms document page kind selection", () => {
	for (const { kind, title, body } of KIND_CASES) {
		it(`shows only the ${kind} body under its title`, async () => {
			stubTermsFetch(() => jsonResponse({ versions: allVersions() }));
			render(<TermsDocumentPage productName={PRODUCT_NAME} kind={kind} />);
			expect(await screen.findByText(body)).toBeInTheDocument();
			expect(document.title).toBe(title);
			expect(
				screen.getByRole("heading", { level: 2, name: title }),
			).toBeInTheDocument();
			for (const other of KIND_CASES) {
				if (other.kind === kind) continue;
				expect(screen.queryByText(other.body)).not.toBeInTheDocument();
			}
		});
	}

	it("requests the current terms once with GET", async () => {
		const fetchMock = stubTermsFetch(() =>
			jsonResponse({ versions: allVersions() }),
		);
		render(
			<TermsDocumentPage productName={PRODUCT_NAME} kind="privacyPolicy" />,
		);
		await screen.findByText("個人情報の扱いを示します");
		expect(requestsOf(fetchMock)).toEqual([
			{ method: "GET", path: "/api/terms/current" },
		]);
	});
});

describe("terms document page effective date", () => {
	const cases = [
		{
			timeZone: "UTC",
			iso: "2026-12-31T15:00:00Z",
			expected: "2027年1月1日",
		},
		{
			timeZone: "UTC",
			iso: "2026-12-31T14:59:59Z",
			expected: "2026年12月31日",
		},
		{
			timeZone: "America/Los_Angeles",
			iso: "2026-12-31T15:00:00Z",
			expected: "2027年1月1日",
		},
		{
			timeZone: "America/Los_Angeles",
			iso: "2026-12-31T14:59:59Z",
			expected: "2026年12月31日",
		},
		{
			timeZone: "Pacific/Kiritimati",
			iso: "2026-12-31T15:00:00Z",
			expected: "2027年1月1日",
		},
		{
			timeZone: "Pacific/Kiritimati",
			iso: "2026-12-31T14:59:59Z",
			expected: "2026年12月31日",
		},
	];

	it("shows the Japan-time calendar date whatever the machine time zone", async () => {
		const original = process.env.TZ;
		try {
			for (const { timeZone, iso, expected } of cases) {
				process.env.TZ = timeZone;
				stubTermsFetch(() =>
					jsonResponse({
						versions: [
							{ ...versionOf("termsOfService", "本文"), effectiveFromIso: iso },
						],
					}),
				);
				const { unmount } = render(
					<TermsDocumentPage
						productName={PRODUCT_NAME}
						kind="termsOfService"
					/>,
				);
				expect(await screen.findByText(expected)).toBeInTheDocument();
				unmount();
				vi.unstubAllGlobals();
			}
		} finally {
			if (original === undefined) delete process.env.TZ;
			else process.env.TZ = original;
		}
	});
});

describe("terms document page markdown rendering", () => {
	const markdownBody = [
		"# 本文の大見出し",
		"",
		"## 中見出し",
		"",
		"### 小見出し",
		"",
		"本文の段落です。[公式サイト](https://example.com/terms)",
		"",
		"- 箇条書きA",
		"- 箇条書きB",
		"",
		"1. 手順一",
		"2. 手順二",
		"",
		"| 項目 | 内容 |",
		"| --- | --- |",
		"| 料金 | 月額 |",
		"",
		"[問い合わせ](mailto:support@example.com)",
	].join("\n");

	const renderBody = async (body: string) => {
		stubTermsFetch(() =>
			jsonResponse({ versions: [versionOf("termsOfService", body)] }),
		);
		return render(
			<TermsDocumentPage productName={PRODUCT_NAME} kind="termsOfService" />,
		);
	};

	it("renders body headings below the page title", async () => {
		await renderBody(markdownBody);
		await screen.findByText("本文の段落です。");
		const levels = [
			{ name: "本文の大見出し" },
			{ name: "中見出し" },
			{ name: "小見出し" },
		];
		for (const { name } of levels) {
			const heading = screen.getByRole("heading", { name });
			expect(Number(heading.tagName.slice(1))).toBeGreaterThanOrEqual(3);
		}
		const titleLevelHeadings = screen
			.getAllByRole("heading")
			.filter((heading) => Number(heading.tagName.slice(1)) <= 2);
		expect(titleLevelHeadings.map((heading) => heading.textContent)).toEqual([
			"利用規約",
		]);
	});

	it("renders unordered and ordered lists as lists with items", async () => {
		await renderBody(markdownBody);
		const unordered = await screen.findByText("箇条書きA");
		expect(unordered.closest("ul")).not.toBeNull();
		expect(
			within(unordered.closest("ul") as HTMLElement).getAllByRole("listitem"),
		).toHaveLength(2);
		const ordered = screen.getByText("手順一");
		expect(ordered.closest("ol")).not.toBeNull();
		expect(
			within(ordered.closest("ol") as HTMLElement).getAllByRole("listitem"),
		).toHaveLength(2);
	});

	it("renders a markdown table as a table", async () => {
		await renderBody(markdownBody);
		const table = await screen.findByRole("table");
		expect(
			within(table).getByRole("columnheader", { name: "項目" }),
		).toBeInTheDocument();
		expect(
			within(table).getByRole("cell", { name: "月額" }),
		).toBeInTheDocument();
	});

	it("renders http, https and mailto links with their addresses", async () => {
		await renderBody(markdownBody);
		expect(
			await screen.findByRole("link", { name: "公式サイト" }),
		).toHaveAttribute("href", "https://example.com/terms");
		expect(screen.getByRole("link", { name: "問い合わせ" })).toHaveAttribute(
			"href",
			"mailto:support@example.com",
		);
	});
});

describe("terms document page HTML and unsafe links", () => {
	const htmlBody = [
		"安全な段落です。",
		"",
		"<script>window.__termsPwned = true</script>",
		"",
		'<img src="x" onerror="window.__termsPwned = true">',
		"",
		"<b>太字の文字</b>",
		"",
		'<iframe src="https://example.com/frame"></iframe>',
	].join("\n");

	it("shows HTML inside the text as text and creates no such element", async () => {
		stubTermsFetch(() =>
			jsonResponse({ versions: [versionOf("termsOfService", htmlBody)] }),
		);
		const { container } = render(
			<TermsDocumentPage productName={PRODUCT_NAME} kind="termsOfService" />,
		);
		await screen.findByText("安全な段落です。");
		expect(container.querySelector("script, img, b, iframe")).toBeNull();
		const bodyText = container.textContent ?? "";
		expect(bodyText).toContain("<script>window.__termsPwned = true</script>");
		expect(bodyText).toContain(
			'<img src="x" onerror="window.__termsPwned = true">',
		);
		expect(bodyText).toContain("<b>");
		expect(bodyText).toContain("太字の文字");
		expect(bodyText).toContain("</b>");
		expect(bodyText).toContain(
			'<iframe src="https://example.com/frame"></iframe>',
		);
	});

	const unsafeDestinations = [
		"javascript:alert(1)",
		"JaVaScRiPt:alert(1)",
		"   javascript:alert(1)",
		"data:text/html,<script>alert(1)</script>",
		"DATA:text/html,hello",
		"vbscript:msgbox(1)",
		"  VBScript:msgbox(1)",
	];

	for (const destination of unsafeDestinations) {
		it(`does not make a link to ${JSON.stringify(destination)}`, async () => {
			stubTermsFetch(() =>
				jsonResponse({
					versions: [
						versionOf("termsOfService", `[危険な文字](${destination})`),
					],
				}),
			);
			const { container, unmount } = render(
				<TermsDocumentPage productName={PRODUCT_NAME} kind="termsOfService" />,
			);
			expect(await screen.findByText("危険な文字")).toBeInTheDocument();
			expect(
				screen.queryByRole("link", { name: "危険な文字" }),
			).not.toBeInTheDocument();
			for (const anchor of Array.from(container.querySelectorAll("a[href]"))) {
				const href = (anchor.getAttribute("href") ?? "").trim().toLowerCase();
				expect(href.startsWith("javascript:")).toBe(false);
				expect(href.startsWith("data:")).toBe(false);
				expect(href.startsWith("vbscript:")).toBe(false);
			}
			unmount();
		});
	}
});

describe("terms document page unavailable states", () => {
	it("says the document is not published when the response has none", async () => {
		stubTermsFetch(() => jsonResponse({ versions: [] }));
		render(
			<TermsDocumentPage productName={PRODUCT_NAME} kind="termsOfService" />,
		);
		expect(await screen.findByText(/公開されていません/)).toBeInTheDocument();
	});

	it("says the document is not published when only another kind is in the response", async () => {
		stubTermsFetch(() =>
			jsonResponse({
				versions: [versionOf("privacyPolicy", "個人情報の扱いを示します")],
			}),
		);
		render(
			<TermsDocumentPage productName={PRODUCT_NAME} kind="termsOfService" />,
		);
		expect(await screen.findByText(/公開されていません/)).toBeInTheDocument();
		expect(
			screen.queryByText("個人情報の扱いを示します"),
		).not.toBeInTheDocument();
	});

	it("says the document is not published on 404", async () => {
		stubTermsFetch(() => jsonResponse({}, 404));
		render(
			<TermsDocumentPage productName={PRODUCT_NAME} kind="termsOfService" />,
		);
		expect(await screen.findByText(/公開されていません/)).toBeInTheDocument();
	});

	const errorCases: Array<{ label: string; respond: () => Promise<Response> }> =
		[
			{ label: "500", respond: () => jsonResponse({}, 500) },
			{
				label: "network failure",
				respond: () => Promise.reject(new TypeError("Failed to fetch")),
			},
		];

	for (const { label, respond } of errorCases) {
		it(`shows an error on ${label}`, async () => {
			stubTermsFetch(respond);
			render(
				<TermsDocumentPage productName={PRODUCT_NAME} kind="termsOfService" />,
			);
			expect(await screen.findByRole("alert")).toBeInTheDocument();
			expect(screen.queryByText(/公開されていません/)).not.toBeInTheDocument();
		});
	}
});
