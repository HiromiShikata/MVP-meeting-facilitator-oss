import type { ReactNode } from "react";
import AppShellLayout from "./adapter/presentation/AppShellLayout";
import { useSessionRead } from "./adapter/repository/useSessionRead";
import type { AppRoute } from "./domain/appRoute";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import MeetingsPage from "../meetings";
import FacilitatorsPage from "../facilitators";
import MeetingDetailPage from "../meeting-detail";
import FacilitatorDetailPage from "../facilitator-detail";
export type AppShellPageProps = {
	route: Exclude<AppRoute, { screen: "login" | "invitationAccept" }>;
};
export default function AppShellPage({ route }: AppShellPageProps) {
	const { session, loading } = useSessionRead();
	if (loading) return <p>読み込み中</p>;
	if (!session) {
		location.href = "/login";
		return null;
	}
	const content =
		route.screen === "account" ? (
			<AccountContent tenantSlug={session.tenantSlug} />
		) : (
			<RouteContent route={route} tenantSlug={session.tenantSlug} />
		);
	return (
		<AppShellLayout
			productName="Facilitator"
			tenantName={session.tenantName}
			userName={session.name}
			tenantSlug={session.tenantSlug}
			isSuperAdmin={session.isSuperAdmin}
			userHref={`/${session.tenantSlug}/settings/users?q=&organization=`}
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
	route: Exclude<
		AppRoute,
		{ screen: "login" | "invitationAccept" | "account" }
	>;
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
		case "notFound":
			return <p>ページが見つかりません</p>;
	}
}
import AccountPage from "../account";
import AdminTenantDetailPage from "../admin-tenant-detail";
import AdminTenantsPage from "../admin-tenants";
import SettingsOrganizationsPage from "../settings-organizations";
import SettingsRoleDetailPage from "../settings-role-detail";
import SettingsRolesPage from "../settings-roles";
import SettingsTenantPage from "../settings-tenant";
import SettingsUserDetailPage from "../settings-user-detail";
import SettingsUsersPage from "../settings-users";
