export default function SidebarNavigation({
	tenantSlug,
	isSuperAdmin,
	currentPath = location.pathname,
	userHref,
	onNavigate,
}: {
	tenantSlug: string;
	isSuperAdmin: boolean;
	currentPath?: string;
	userHref?: string;
	onNavigate?: () => void;
}) {
	const items = [
		{ label: "会議", href: `/${tenantSlug}/meetings` },
		{ label: "ファシリテーター", href: `/${tenantSlug}/facilitators` },
		{ label: "組織", href: `/${tenantSlug}/settings/organizations` },
		{ label: "ユーザー", href: userHref || `/${tenantSlug}/settings/users` },
		{ label: "ロール", href: `/${tenantSlug}/settings/roles` },
		{ label: "テナント", href: `/${tenantSlug}/settings/tenant` },
		...(isSuperAdmin
			? [{ label: "テナント一覧", href: "/admin/tenants" }]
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
