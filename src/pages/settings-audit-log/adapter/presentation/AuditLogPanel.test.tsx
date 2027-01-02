import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AuditLogPanel from "./AuditLogPanel";

const baseProps = {
	period: "30d" as const,
	userId: "",
	users: [{ id: "user-1", name: "Example User" }],
	hasMore: false,
	onChangePeriod: vi.fn(),
	onChangeUser: vi.fn(),
	onLoadMore: vi.fn(),
};

describe("AuditLogPanel", () => {
	it("shows the permission message when the viewer may not read the audit log", () => {
		render(<AuditLogPanel {...baseProps} status="forbidden" rows={[]} />);
		expect(
			screen.getByText("監査ログを見る権限がありません"),
		).toBeInTheDocument();
	});

	it("shows the empty message when no log matches the filter", () => {
		render(<AuditLogPanel {...baseProps} status="ready" rows={[]} />);
		expect(
			screen.getByText("該当する監査ログはありません"),
		).toBeInTheDocument();
	});

	it("renders each row and loads the next page on request", () => {
		const onLoadMore = vi.fn();
		render(
			<AuditLogPanel
				{...baseProps}
				status="ready"
				hasMore={true}
				onLoadMore={onLoadMore}
				rows={[
					{
						id: "log-1",
						occurredAtText: "12/27 10:14",
						userName: "Example User",
						actionLabel: "データをエクスポート",
						targetLabel: "テナント",
					},
				]}
			/>,
		);
		expect(screen.getByText("データをエクスポート")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "続きを読む" }));
		expect(onLoadMore).toHaveBeenCalledTimes(1);
	});

	it("reports the chosen period and user filter", () => {
		const onChangePeriod = vi.fn();
		const onChangeUser = vi.fn();
		render(
			<AuditLogPanel
				{...baseProps}
				status="ready"
				rows={[]}
				onChangePeriod={onChangePeriod}
				onChangeUser={onChangeUser}
			/>,
		);
		fireEvent.change(screen.getByLabelText("期間"), {
			target: { value: "7d" },
		});
		expect(onChangePeriod).toHaveBeenCalledWith("7d");
		fireEvent.change(screen.getByLabelText("利用者"), {
			target: { value: "user-1" },
		});
		expect(onChangeUser).toHaveBeenCalledWith("user-1");
	});
});
