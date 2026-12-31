import type { ReactNode } from "react";
import { productName } from "../../domain/productName";
import AppShellLayout from "./adapter/presentation/AppShellLayout";
import AppShellLoadingFrame from "./adapter/presentation/AppShellLoadingFrame";
import { useSessionRead } from "./adapter/repository/useSessionRead";
import {
	isPaidOnlyRoute,
	isStopExemptRoute,
	type ShellAppRoute,
} from "./domain/appRoute";
import TenantAccessStoppedPage from "../tenant-access-stopped";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import MeetingsPage from "../meetings";
import FacilitatorsPage from "../facilitators";
import MeetingDetailPage from "../meeting-detail";
import FacilitatorDetailPage from "../facilitator-detail";
import { useDocumentTitle } from "../useDocumentTitle";
import {
	usePaidSignUpEnabled,
	useAuthConfig,
} from "../../components/ui/paidSignUpFlag";
export type AppShellPageProps = {
	route: ShellAppRoute;
};
export default function AppShellPage({ route }: AppShellPageProps) {
	useDocumentTitle(route.screen === "notFound" ? "ページが見つかりません" : "");
	const paidSignUpEnabled = usePaidSignUpEnabled();
	const paidSignUpPending = useAuthConfig() === null && isPaidOnlyRoute(route);
	const { session, loading } = useSessionRead();
	if (loading || paidSignUpPending)
		return paidSignUpEnabled || paidSignUpPending ? (
			<AppShellLoadingFrame productName={productName} />
		) : (
			<p>読み込み中</p>
		);
	if (!session) {
		location.href = "/login";
		return null;
	}
	const visibleRoute: ShellAppRoute =
		isPaidOnlyRoute(route) && !paidSignUpEnabled
			? { screen: "notFound" }
			: route;
	const routeContent =
		visibleRoute.screen === "account" ? (
			<AccountContent tenantSlug={session.tenantSlug} />
		) : (
			<RouteContent route={visibleRoute} tenantSlug={session.tenantSlug} />
		);
	const content =
		!paidSignUpEnabled || isStopExemptRoute(visibleRoute) ? (
			routeContent
		) : (
			<TenantAccessStoppedPage
				tenantName={session.tenantName}
				tenantSlug={session.tenantSlug}
				permissions={session.permissions}
				stop={session.tenantAccessStop}
			>
				{routeContent}
			</TenantAccessStoppedPage>
		);
	return (
		<AppShellLayout
			productName={productName}
			tenantName={session.tenantName}
			userName={session.name}
			tenantSlug={session.tenantSlug}
			isSuperAdmin={session.isSuperAdmin}
			userHref={`/${session.tenantSlug}/settings/users?q=&organization=`}
			permissions={session.permissions}
			paidSignUpEnabled={paidSignUpEnabled}
			onLogout={() => {
				void facilitatorApiClient("/logout", { method: "POST" });
			}}
		>
			{content}
		</AppShellLayout>
	);
}
function AccountContent({ tenantSlug }: { tenantSlug: string }) {
	return <AccountPage tenantSlug={tenantSlug} />;
}
function RouteContent({
	route,
	tenantSlug,
}: {
	route: Exclude<ShellAppRoute, { screen: "account" }>;
	tenantSlug: string;
}): ReactNode {
	switch (route.screen) {
		case "meetings":
			return <MeetingsPage tenantSlug={route.tenantSlug} />;
		case "facilitators":
			return <FacilitatorsPage tenantSlug={route.tenantSlug} />;
		case "meetingDetail":
			return (
				<MeetingDetailPage
					tenantSlug={route.tenantSlug}
					meetingId={route.meetingId}
					tab={route.tab}
				/>
			);
		case "facilitatorDetail":
			return (
				<FacilitatorDetailPage
					tenantSlug={route.tenantSlug}
					facilitatorId={route.facilitatorId}
					tab={route.tab}
				/>
			);
		case "settingsOrganizations":
			return <SettingsOrganizationsPage tenantSlug={route.tenantSlug} />;
		case "settingsUsers":
			return <SettingsUsersPage tenantSlug={route.tenantSlug} />;
		case "settingsUserDetail":
			return (
				<SettingsUserDetailPage
					tenantSlug={route.tenantSlug}
					userId={route.userId}
				/>
			);
		case "settingsRoles":
			return <SettingsRolesPage tenantSlug={route.tenantSlug} />;
		case "settingsRoleDetail":
			return (
				<SettingsRoleDetailPage
					tenantSlug={route.tenantSlug}
					roleId={route.roleId}
				/>
			);
		case "settingsTenant":
			return <SettingsTenantPage tenantSlug={route.tenantSlug} />;
		case "adminTenants":
			return <AdminTenantsPage tenantSlug={tenantSlug} />;
		case "adminTenantDetail":
			return (
				<AdminTenantDetailPage tenantSlug={tenantSlug} slug={route.slug} />
			);
		case "settingsBilling":
			return <SettingsBillingPage tenantSlug={route.tenantSlug} />;
		case "settingsDataExport":
			return <SettingsDataExportPage />;
		case "settingsSecurity":
			return <SettingsSecurityPage />;
		case "settingsSso":
			return <SettingsSsoPage />;
		case "settingsAuditLog":
			return <SettingsAuditLogPage />;
		case "notFound":
			return <p>ページが見つかりません</p>;
	}
}
import AccountPage from "../account";
import SettingsAuditLogPage from "../settings-audit-log";
import SettingsBillingPage from "../settings-billing";
import SettingsDataExportPage from "../settings-data-export";
import SettingsSecurityPage from "../settings-security";
import SettingsSsoPage from "../settings-sso";
import AdminTenantDetailPage from "../admin-tenant-detail";
import AdminTenantsPage from "../admin-tenants";
import SettingsOrganizationsPage from "../settings-organizations";
import SettingsRoleDetailPage from "../settings-role-detail";
import SettingsRolesPage from "../settings-roles";
import SettingsTenantPage from "../settings-tenant";
import SettingsUserDetailPage from "../settings-user-detail";
import SettingsUsersPage from "../settings-users";
