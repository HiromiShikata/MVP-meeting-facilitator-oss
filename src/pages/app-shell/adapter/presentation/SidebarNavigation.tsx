import type { PermissionKey } from "../../../../domain/entity/Permission";
export default function SidebarNavigation({
	tenantSlug,
	isSuperAdmin,
	currentPath = location.pathname,
	userHref,
	onNavigate,
	permissions = [],
	paidSignUpEnabled = false,
}: {
	tenantSlug: string;
	isSuperAdmin: boolean;
	currentPath?: string;
	userHref?: string;
	onNavigate?: () => void;
	permissions?: readonly PermissionKey[];
	paidSignUpEnabled?: boolean;
}) {
	const paidEntryAllowed = (permission: PermissionKey) =>
		paidSignUpEnabled && permissions.includes(permission);
	const items = [
		{ label: "会議", href: `/${tenantSlug}/meetings` },
		{ label: "ファシリテーター", href: `/${tenantSlug}/facilitators` },
		...(permissions.includes("manageOrganizations")
			? [{ label: "組織", href: `/${tenantSlug}/settings/organizations` }]
			: []),
		...(permissions.includes("inviteAndManageUsers")
			? [
					{
						label: "ユーザー",
						href: userHref || `/${tenantSlug}/settings/users`,
					},
				]
			: []),
		...(permissions.includes("manageRoles")
			? [{ label: "ロール", href: `/${tenantSlug}/settings/roles` }]
			: []),
		...(permissions.includes("manageTenantSettings")
			? [{ label: "テナント", href: `/${tenantSlug}/settings/tenant` }]
			: []),
		...(isSuperAdmin
			? [{ label: "テナント一覧", href: "/admin/tenants" }]
			: []),
		...(paidEntryAllowed("manageContract")
			? [{ label: "契約と支払い", href: `/${tenantSlug}/settings/billing` }]
			: []),
		...(paidEntryAllowed("exportTenantData")
			? [
					{
						label: "データのエクスポート",
						href: `/${tenantSlug}/settings/data-export`,
					},
				]
			: []),
		...(paidSignUpEnabled
			? [{ label: "セキュリティ", href: `/${tenantSlug}/settings/security` }]
			: []),
		...(paidEntryAllowed("manageIdentityProvider")
			? [{ label: "SSO", href: `/${tenantSlug}/settings/sso` }]
			: []),
		...(paidEntryAllowed("viewAuditLog")
			? [{ label: "監査ログ", href: `/${tenantSlug}/settings/audit-log` }]
			: []),
	];
	return (
		<nav aria-label="サイドバー" className="sidebar-navigation">
			{items.map((item) => (
				<a
					key={item.href}
					href={item.href}
					onClick={(event) => {
						event.preventDefault();
						onNavigate?.();
						history.pushState(null, "", item.href);
						window.dispatchEvent(new PopStateEvent("popstate"));
					}}
					aria-current={
						currentPath === item.href || currentPath.startsWith(`${item.href}/`)
							? "page"
							: undefined
					}
				>
					{item.label}
				</a>
			))}
		</nav>
	);
}
