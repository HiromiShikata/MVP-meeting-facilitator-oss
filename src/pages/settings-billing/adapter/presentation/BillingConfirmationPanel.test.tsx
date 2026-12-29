import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BillingConfirmationPanel from "./BillingConfirmationPanel";

describe("billing confirmation panel", () => {
	it("shows the confirming text and no buttons while polling", () => {
		render(
			<BillingConfirmationPanel
				phase="polling"
				onRecheck={vi.fn()}
				onOpenPortal={vi.fn()}
			/>,
		);
		expect(screen.getByText("お支払いを確認しています")).toBeInTheDocument();
		expect(screen.queryAllByRole("button")).toEqual([]);
	});

	it("offers a check-again button and the portal only when available after timing out", () => {
		const onRecheck = vi.fn();
		const { rerender } = render(
			<BillingConfirmationPanel
				phase="timed-out"
				onRecheck={onRecheck}
				onOpenPortal={vi.fn()}
			/>,
		);
		expect(screen.getByText("確認に時間がかかっています")).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "支払い方法・領収書" }),
		).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "再確認" }));
		expect(onRecheck).toHaveBeenCalledTimes(1);
		rerender(
			<BillingConfirmationPanel
				phase="timed-out"
				portalAvailable
				onRecheck={onRecheck}
				onOpenPortal={vi.fn()}
			/>,
		);
		expect(
			screen.getByRole("button", { name: "支払い方法・領収書" }),
		).toBeInTheDocument();
	});
});
