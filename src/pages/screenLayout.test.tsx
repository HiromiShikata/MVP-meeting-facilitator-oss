const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<typeof import("../components/ui/paidSignUpFlag")>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PricingPlanCard from "./pricing/adapter/presentation/PricingPlanCard";
import BillingContractPanel from "./settings-billing/adapter/presentation/BillingContractPanel";
import RoleUserList from "./settings-role-detail/adapter/presentation/RoleUserList";
import TwoFactorSetupPanel from "./settings-security/adapter/presentation/TwoFactorSetupPanel";
import OidcRedirectUriPanel from "./settings-sso/adapter/presentation/OidcRedirectUriPanel";
import SettingsUsersPage from "./settings-users";
import SignUpConfirmation from "./sign-up/adapter/presentation/SignUpConfirmation";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("screen layout", () => {
	it("stacks contract labels above values on narrow screens", () => {
		render(
			<SignUpConfirmation
				plan={{
					id: "plan",
					monthlyAmountIncludingTaxYen: 1100,
					monthlyAmountExcludingTaxYen: 1000,
					includedMeetingMinutes: 1800,
				}}
				documents={[]}
				loadFailed={false}
				onRetryLoad={() => {}}
				consented={false}
				onConsentChange={() => {}}
				payErrorMessage={null}
				tenantRefused={false}
				busy={false}
				onPay={() => {}}
			/>,
		);
		expect(screen.getByText("データの保持").closest("dl")).toHaveClass(
			"ui-label-value-list-stacked",
		);
	});

	it("stacks the contract period below its label on narrow screens", () => {
		render(
			<BillingContractPanel
				contract={{
					status: "active",
					planId: "plan",
					currentPeriodStartIso: "2026-12-29T00:00:00.000Z",
					currentPeriodEndIso: "2027-01-28T00:00:00.000Z",
					cancelRequestedAtIso: null,
					deletionScheduledAtIso: null,
					includedMeetingMinutes: 1800,
					monthlyAmountIncludingTaxYen: 1100,
					monthlyAmountExcludingTaxYen: 1000,
					usedMeetingMinutes: 750,
					remainingMeetingMinutes: 1050,
				}}
				payments={[]}
				dataExportHref="/acme/settings/data-export"
				busy={false}
				onCancel={() => {}}
				onWithdrawCancel={() => {}}
				onOpenPortal={() => {}}
				onStartCheckout={() => {}}
			/>,
		);
		expect(screen.getByText("現在の契約期間").closest("dl")).toHaveClass(
			"ui-label-value-list-stacked",
		);
	});

	it("stacks the manual entry key on narrow screens", () => {
		render(
			<TwoFactorSetupPanel
				secret="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
				qrCodeDataUrl={null}
				errorMessage={null}
				onEnable={() => {}}
			/>,
		);
		expect(screen.getByText("手入力の鍵").closest("dl")).toHaveClass(
			"ui-label-value-list-stacked",
		);
	});

	it("wraps the pricing features only between feature names", () => {
		render(
			<PricingPlanCard
				productName="Facilitator"
				plan={{
					id: "plan",
					monthlyAmountIncludingTaxYen: 1100,
					monthlyAmountExcludingTaxYen: 1000,
					includedMeetingMinutes: 1800,
				}}
			/>,
		);
		for (const feature of [
			"SSO、",
			"二要素認証、",
			"監査ログ、",
			"ロールと権限",
		])
			expect(screen.getByText(feature)).toHaveClass("pricing-plan-feature");
	});

	it("shows the redirect URI in the same layout as the SAML endpoints", () => {
		const { container } = render(
			<OidcRedirectUriPanel redirectUri="https://app.example.com/callback" />,
		);
		expect(container.querySelector(".sso-endpoints code")).not.toBeNull();
		expect(
			container.querySelector(".sso-endpoint-value button"),
		).not.toBeNull();
	});

	it("groups the user page actions beside each other", async () => {
		vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
		render(<SettingsUsersPage tenantSlug="acme" />);
		const invite = screen.getByRole("button", { name: "招待" });
		const upload = screen.getByRole("button", { name: "CSV をアップロード" });
		expect(invite.parentElement).toHaveClass("actions");
		expect(upload.parentElement).toBe(invite.parentElement);
	});

	it("says that a role has no users", () => {
		render(<RoleUserList users={[]} />);
		expect(screen.getByText("ユーザーはいません")).toBeInTheDocument();
	});
});
