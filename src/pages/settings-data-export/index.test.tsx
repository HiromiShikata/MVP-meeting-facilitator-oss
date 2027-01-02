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
import SettingsDataExportPage from "./index";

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

const me = {
	name: "担当者",
	email: "staff@example.test",
	tenantName: "架空商事株式会社",
	tenantSlug: "kakuu",
	isSuperAdmin: false,
};

const exportItem = (overrides: Record<string, unknown>) => ({
	id: "export-ready",
	status: "ready",
	requestedByUserId: "user-1",
	requestedAtIso: "2026-12-20T03:00:00Z",
	expiresAtIso: "2999-01-01T00:00:00Z",
	...overrides,
});

const readyItem = exportItem({ id: "export-ready" });

const baseRoutes = (
	items: Record<string, unknown>[],
	extra: Record<string, Route> = {},
): Record<string, Route> => ({
	"GET /api/me": () => json(me),
	"GET /api/billing": () => json({ contract: null, payments: [] }),
	"GET /api/tenant/data-exports": () => json({ items }),
	...extra,
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("settings data export page: export states", () => {
	it.each([
		{
			label: "a ready export",
			item: readyItem,
			state: "完了",
			download: true,
		},
		{
			label: "an export past its expiry",
			item: exportItem({
				id: "export-expired",
				expiresAtIso: "2000-01-01T00:00:00Z",
			}),
			state: "期限切れ",
			download: false,
		},
		{
			label: "a failed export",
			item: exportItem({ id: "export-failed", status: "failed" }),
			state: "失敗",
			download: false,
		},
	])(
		"$label shows '$state' and offers a download only when ready",
		async ({ item, state, download }) => {
			const fetchMock = stubRoutes(
				baseRoutes([item], {
					[`GET /api/tenant/data-exports/${item.id}/files`]: () =>
						json({ items: [] }),
				}),
			);
			render(<SettingsDataExportPage />);
			expect(await screen.findByText(state)).toBeInTheDocument();
			const downloadLinks = screen.queryAllByRole("link", {
				name: "ダウンロード",
			});
			expect(downloadLinks).toHaveLength(download ? 1 : 0);
			const requestedFiles = () =>
				sentRequests(fetchMock).some((request) =>
					request.path.endsWith("/files"),
				);
			if (download) {
				await waitFor(() => expect(requestedFiles()).toBe(true));
			} else {
				expect(requestedFiles()).toBe(false);
			}
		},
	);

	it("shows the empty history message when there are no exports", async () => {
		stubRoutes(baseRoutes([]));
		render(<SettingsDataExportPage />);
		expect(
			await screen.findByText("エクスポート履歴はありません"),
		).toBeInTheDocument();
	});

	it("shows the retention deadline from the billing contract", async () => {
		stubRoutes({
			...baseRoutes([]),
			"GET /api/billing": () =>
				json({
					contract: {
						status: "cancelScheduled",
						planId: "plan-standard",
						currentPeriodStartIso: "2026-12-01T15:00:00Z",
						currentPeriodEndIso: "2027-01-31T14:59:59Z",
						cancelRequestedAtIso: "2027-01-10T00:00:00Z",
						deletionScheduledAtIso: "2027-04-30T15:00:00Z",
						includedMeetingMinutes: 1500,
						usedMeetingMinutes: 0,
						remainingMeetingMinutes: 1500,
						monthlyAmountIncludingTaxYen: 44000,
						monthlyAmountExcludingTaxYen: 40000,
					},
					payments: [],
				}),
		});
		render(<SettingsDataExportPage />);
		expect(await screen.findByText("2027年5月1日まで")).toBeInTheDocument();
	});

	it("shows no retention line and no error when billing is forbidden", async () => {
		stubRoutes({
			...baseRoutes([]),
			"GET /api/billing": () => json({ error: { code: "forbidden" } }, 403),
		});
		render(<SettingsDataExportPage />);
		expect(
			await screen.findByText("エクスポート履歴はありません"),
		).toBeInTheDocument();
		expect(screen.queryByText(/保持期限/)).not.toBeInTheDocument();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});
});

describe("settings data export page: files of a finished export", () => {
	const files = [
		{ index: 0, name: "meetings.json", sizeBytes: 2048 },
		{ index: 1, name: "recordings.zip", sizeBytes: null },
		{ index: 2, name: "empty.txt", sizeBytes: 0 },
	];

	it("lists every file with a link to its exact address", async () => {
		stubRoutes(
			baseRoutes([readyItem], {
				"GET /api/tenant/data-exports/export-ready/files": () =>
					json({ items: files }),
			}),
		);
		render(<SettingsDataExportPage />);
		for (const file of files) {
			const link = await screen.findByRole("link", { name: file.name });
			expect(link).toHaveAttribute(
				"href",
				`/api/tenant/data-exports/export-ready/files/${file.index}`,
			);
			expect(link).toHaveAttribute("download");
		}
		expect(
			screen.getAllByRole("link", { name: /\.(json|zip|txt)$/ }),
		).toHaveLength(files.length);
	});

	it("shows no size for a null size and never shows NaN", async () => {
		stubRoutes(
			baseRoutes([readyItem], {
				"GET /api/tenant/data-exports/export-ready/files": () =>
					json({ items: files }),
			}),
		);
		render(<SettingsDataExportPage />);
		const nullSizeLink = await screen.findByRole("link", {
			name: "recordings.zip",
		});
		expect(nullSizeLink.closest("li")?.textContent).toBe("recordings.zip");
		expect(document.body.textContent).not.toContain("NaN");
	});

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
		{
			status: 404,
			body: { error: { code: "notFound" } },
			message: "対象が見つかりません",
		},
		{
			status: 409,
			body: { error: { code: "exportNotReady" } },
			message: "エクスポートが完了していません",
		},
		{
			status: 410,
			body: { error: { code: "exportExpired" } },
			message: "ダウンロード期限が切れています",
		},
		{ status: 500, body: {}, message: "サーバーエラー（500）" },
	])(
		"a files request answering $status shows '$message' and no file link",
		async ({ status, body, message }) => {
			stubRoutes(
				baseRoutes([readyItem], {
					"GET /api/tenant/data-exports/export-ready/files": () =>
						json(body, status),
				}),
			);
			render(<SettingsDataExportPage />);
			expect(await screen.findByText(message)).toBeInTheDocument();
			expect(
				screen.queryByRole("link", { name: /\.(json|zip|txt)$/ }),
			).not.toBeInTheDocument();
		},
	);

	it.each([{ files: [], text: "添付ファイルなし" }])(
		"a finished export with no files shows '$text'",
		async ({ files: list, text }) => {
			stubRoutes(
				baseRoutes([readyItem], {
					"GET /api/tenant/data-exports/export-ready/files": () =>
						json({ items: list }),
				}),
			);
			render(<SettingsDataExportPage />);
			expect(await screen.findByText(text)).toBeInTheDocument();
		},
	);
});

describe("settings data export page: creating an export", () => {
	it("sends one create request on a double click and shows the running state until it finishes", async () => {
		let resolveCreate: (response: Response) => void = () => undefined;
		let created = false;
		const createdRow = exportItem({ id: "export-new" });
		const fetchMock = stubRoutes({
			"GET /api/me": () => json(me),
			"GET /api/billing": () => json({ contract: null, payments: [] }),
			"GET /api/tenant/data-exports": () =>
				json({ items: created ? [createdRow] : [] }),
			"POST /api/tenant/data-exports": () =>
				new Promise<Response>((resolve) => {
					resolveCreate = resolve;
				}),
			"GET /api/tenant/data-exports/export-new/files": () =>
				json({ items: [] }),
		});
		render(<SettingsDataExportPage />);
		const create = await screen.findByRole("button", {
			name: "エクスポートを作成",
		});
		fireEvent.click(create);
		fireEvent.click(create);
		expect(await screen.findByRole("status")).toHaveTextContent("作成中");
		expect(screen.getByRole("button", { name: "作成中" })).toBeDisabled();
		created = true;
		resolveCreate(
			json(
				{
					id: "export-new",
					status: "ready",
					requestedAtIso: createdRow.requestedAtIso,
					expiresAtIso: createdRow.expiresAtIso,
				},
				201,
			),
		);
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "エクスポートを作成" }),
			).toBeEnabled(),
		);
		const posts = sentRequests(fetchMock).filter(
			(request) => request.method === "POST",
		);
		expect(posts).toEqual([
			{ method: "POST", path: "/api/tenant/data-exports", body: null },
		]);
	});

	it.each([
		{
			status: 403,
			body: { error: { code: "forbidden" } },
			message: "この操作の権限がありません",
		},
		{ status: 500, body: {}, message: "サーバーエラー（500）" },
	])(
		"a create request answering $status shows '$message'",
		async ({ status, body, message }) => {
			stubRoutes(
				baseRoutes([], {
					"POST /api/tenant/data-exports": () => json(body, status),
				}),
			);
			render(<SettingsDataExportPage />);
			fireEvent.click(
				await screen.findByRole("button", { name: "エクスポートを作成" }),
			);
			expect(await screen.findByText(message)).toBeInTheDocument();
		},
	);
});

describe("settings data export page: list failures", () => {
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
		"an export list request answering $status shows '$message'",
		async ({ status, body, message }) => {
			stubRoutes({
				"GET /api/me": () => json(me),
				"GET /api/billing": () => json({ contract: null, payments: [] }),
				"GET /api/tenant/data-exports": () => json(body, status),
			});
			render(<SettingsDataExportPage />);
			expect(await screen.findByText(message)).toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: "エクスポートを作成" }),
			).not.toBeInTheDocument();
		},
	);
});
