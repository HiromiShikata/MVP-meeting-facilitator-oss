import { useEffect, useState, type ReactNode } from "react";
import HeaderBar from "./HeaderBar";
import SidebarNavigation from "./SidebarNavigation";
import type { PermissionKey } from "../../../../domain/entity/Permission";
const NAVIGATION_BREAKPOINT = 1100;
export type AppShellLayoutProps = {
	children: ReactNode;
	productName: string;
	tenantName: string;
	userName: string;
	tenantSlug: string;
	isSuperAdmin: boolean;
	userHref: string;
	onLogout: () => void;
	permissions?: readonly PermissionKey[];
	paidSignUpEnabled?: boolean;
};
export default function AppShellLayout({
	children,
	productName,
	tenantName,
	userName,
	tenantSlug,
	isSuperAdmin,
	userHref,
	onLogout,
	permissions,
	paidSignUpEnabled,
}: AppShellLayoutProps) {
	const [navigationOpen, setNavigationOpen] = useState(false);
	const [isMobile, setIsMobile] = useState(
		() => window.innerWidth <= NAVIGATION_BREAKPOINT,
	);
	useEffect(() => {
		const updateNavigationMode = () =>
			setIsMobile(window.innerWidth <= NAVIGATION_BREAKPOINT);
		window.addEventListener("resize", updateNavigationMode);
		return () => window.removeEventListener("resize", updateNavigationMode);
	}, []);
	return (
		<div className={`app-shell${isMobile ? " navigation-mobile" : ""}`}>
			<HeaderBar
				productName={productName}
				tenantName={tenantName}
				userName={userName}
				onMenu={() => setNavigationOpen((current) => !current)}
				navigationOpen={navigationOpen}
				onLogout={onLogout}
			/>
			{(!isMobile || navigationOpen) && (
				<aside className={navigationOpen ? "navigation-open" : ""}>
					<SidebarNavigation
						tenantSlug={tenantSlug}
						isSuperAdmin={isSuperAdmin}
						userHref={userHref}
						onNavigate={() => setNavigationOpen(false)}
						permissions={permissions}
						paidSignUpEnabled={paidSignUpEnabled}
					/>
				</aside>
			)}
			<main className="page-content">{children}</main>
		</div>
	);
}
