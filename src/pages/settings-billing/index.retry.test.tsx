import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SettingsBillingPage from "./index";

const billing = {
	contract: {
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
	},
	payments: [],
};

afterEach(() => vi.unstubAllGlobals());

describe("settings billing retry", () => {
	it("retries a server failure and shows billing content after success", async () => {
		let attempts = 0;
		const fetchMock = vi.fn(() => {
			attempts += 1;
			return Promise.resolve(
				attempts === 1
					? new Response("{}", { status: 500 })
					: new Response(JSON.stringify(billing), { status: 200 }),
			);
		});
		vi.stubGlobal("fetch", fetchMock);
		render(<SettingsBillingPage tenantSlug="kakuu" />);

		await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument(), {
			timeout: 1000,
		});
		fireEvent.click(screen.getByRole("button", { name: "再試行" }));
		await screen.findByText("契約中");
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});
