import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
import { useViewportWidthAtMost } from "../../../../components/ui/useViewportWidthAtMost";
import HeaderUserMenu from "./HeaderUserMenu";
export type HeaderBarProps = {
	productName: string;
	tenantName: string;
	userName: string;
	onMenu: () => void;
	navigationOpen: boolean;
	onLogout: () => void;
};
export default function HeaderBar({
	productName,
	tenantName,
	userName,
	onMenu,
	navigationOpen,
	onLogout,
}: HeaderBarProps) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	const followedCompact = useViewportWidthAtMost(900, paidSignUpEnabled);
	const compact = paidSignUpEnabled
		? followedCompact
		: window.innerWidth <= 900;
	return (
		<header className="header-bar">
			<button
				className="mobile-navigation-trigger"
				type="button"
				aria-label="メニュー"
				aria-expanded={navigationOpen}
				onClick={onMenu}
			>
				☰
			</button>
			<strong>{productName}</strong>
			{!compact && <span className="tenant-name">{tenantName}</span>}
			<HeaderUserMenu
				userName={userName}
				compact={compact}
				onAccount={() => {
					location.href = "/account";
				}}
				onLogout={onLogout}
			/>
		</header>
	);
}
