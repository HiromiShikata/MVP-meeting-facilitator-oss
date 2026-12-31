const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<typeof import("../components/ui/paidSignUpFlag")>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppShellPage from "./app-shell/AppShellPage";
import FacilitatorDetailPage from "./facilitator-detail";
import MeetingDetailPage from "./meeting-detail";
import SettingsBillingPage from "./settings-billing";
import SettingsDataExportPage from "./settings-data-export";
import SettingsRoleDetailPage from "./settings-role-detail";
import AuditLogPanel from "./settings-audit-log/adapter/presentation/AuditLogPanel";
import TwoFactorLoadStatus from "./settings-security/adapter/presentation/TwoFactorLoadStatus";
import SsoLoadStatus from "./settings-sso/adapter/presentation/SsoLoadStatus";
import TenantAccessStoppedPage from "./tenant-access-stopped";

const loadingViews: Array<{ name: string; view: ReactElement }> = [
	{ name: "billing", view: <SettingsBillingPage tenantSlug="acme" /> },
	{ name: "data export", view: <SettingsDataExportPage /> },
	{ name: "role detail", view: <SettingsRoleDetailPage tenantSlug="acme" /> },
	{
		name: "meeting detail",
		view: <MeetingDetailPage tenantSlug="acme" meetingId="m1" tab="minutes" />,
	},
	{
		name: "facilitator detail",
		view: (
			<FacilitatorDetailPage tenantSlug="acme" facilitatorId="f1" tab="basic" />
		),
	},
	{
		name: "stopped tenant",
		view: (
			<TenantAccessStoppedPage
				tenantName="Example"
				tenantSlug="acme"
				permissions={["manageContract"]}
				stop={{ kind: "paymentFailed", deletionScheduledAtIso: null }}
			>
				content
			</TenantAccessStoppedPage>
		),
	},
	{
		name: "audit log",
		view: (
			<AuditLogPanel
				status="loading"
				period="30d"
				userId=""
				users={[]}
				rows={[]}
				hasMore={false}
				onChangePeriod={() => {}}
				onChangeUser={() => {}}
				onLoadMore={() => {}}
			/>
		),
	},
	{ name: "two factor", view: <TwoFactorLoadStatus status="loading" /> },
	{ name: "single sign-on", view: <SsoLoadStatus status="loading" /> },
];

beforeEach(() => {
	vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("loading screens", () => {
	it.each(loadingViews)("announces loading on the $name screen", ({ view }) => {
		const { container } = render(view);
		expect(screen.getByRole("status")).toHaveTextContent("読み込み中");
		expect(container.querySelector(".ui-loading")).not.toBeNull();
	});

	it("shows the base loading paragraph on the application shell while the session loads, before the flag is known", () => {
		paidSignUpFlag.enabled = false;
		const { container } = render(
			<AppShellPage route={{ screen: "meetings", tenantSlug: "acme" }} />,
		);
		expect(container.querySelector("p")).toHaveTextContent("読み込み中");
		expect(screen.queryByRole("status")).toBeNull();
		expect(screen.queryByRole("banner")).toBeNull();
	});
});
