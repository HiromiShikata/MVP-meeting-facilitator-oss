import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TenantDataExportItem } from "../../domain/TenantDataExportView";
import DataExportPanel from "./DataExportPanel";

const item = (
	overrides: Partial<TenantDataExportItem>,
): TenantDataExportItem => ({
	id: "export-1",
	status: "ready",
	requestedByUserId: "user-1",
	requestedAtIso: "2026-12-27T01:14:00Z",
	expiresAtIso: "2027-01-03T01:14:00Z",
	...overrides,
});

describe("DataExportPanel", () => {
	it("shows the empty history message when there are no exports", () => {
		render(
			<DataExportPanel
				tenantName="サンプル株式会社"
				items={[]}
				nowIso="2026-12-28T00:00:00Z"
				creating={false}
				onCreate={vi.fn()}
			/>,
		);
		expect(screen.getByText("サンプル株式会社")).toBeInTheDocument();
		expect(
			screen.getByText("エクスポート履歴はありません"),
		).toBeInTheDocument();
	});

	it("gives a download link only for a ready, unexpired export", () => {
		render(
			<DataExportPanel
				tenantName="サンプル株式会社"
				items={[
					item({ id: "ready-1" }),
					item({ id: "old-1", expiresAtIso: "2026-12-27T00:00:00Z" }),
					item({ id: "bad-1", status: "failed", expiresAtIso: null }),
				]}
				nowIso="2026-12-28T00:00:00Z"
				creating={false}
				onCreate={vi.fn()}
			/>,
		);
		const links = screen.getAllByRole("link", { name: "ダウンロード" });
		expect(links).toHaveLength(1);
		expect(links[0]).toHaveAttribute(
			"href",
			"/api/tenant/data-exports/ready-1/download",
		);
		expect(screen.getByText("期限切れ")).toBeInTheDocument();
		expect(screen.getByText("失敗")).toBeInTheDocument();
	});

	it("calls onCreate and disables the button while creating", () => {
		const onCreate = vi.fn();
		const { rerender } = render(
			<DataExportPanel
				tenantName="サンプル株式会社"
				items={[]}
				nowIso="2026-12-28T00:00:00Z"
				creating={false}
				onCreate={onCreate}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "エクスポートを作成" }));
		expect(onCreate).toHaveBeenCalledTimes(1);
		rerender(
			<DataExportPanel
				tenantName="サンプル株式会社"
				items={[]}
				nowIso="2026-12-28T00:00:00Z"
				creating
				onCreate={onCreate}
			/>,
		);
		expect(screen.getByRole("button", { name: "作成中" })).toBeDisabled();
	});
});
