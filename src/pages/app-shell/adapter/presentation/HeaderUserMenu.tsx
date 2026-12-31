import { useState } from "react";
import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
import { UserIcon } from "../../../../components/ui/UserIcon";
export default function HeaderUserMenu({
	userName,
	compact = false,
	onAccount,
	onLogout,
}: {
	userName: string;
	compact?: boolean;
	onAccount: () => void;
	onLogout: () => void;
}) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	const compactMark = paidSignUpEnabled ? <UserIcon /> : "◉";
	const [open, setOpen] = useState(false);
	return (
		<div
			className={`account-menu${compact ? " account-menu-compact" : ""}`}
			style={{ marginLeft: "auto" }}
		>
			{!compact && <span>{userName}</span>}
			<button
				className="account-trigger"
				style={{ backgroundColor: "#1b2a41", color: "#fff" }}
				aria-label="ユーザー"
				type="button"
				onKeyDown={(event) => {
					if (event.key === "Escape") setOpen(false);
				}}
				onClick={() => setOpen(!open)}
			>
				{compact ? compactMark : "▼"}
			</button>
			{open && (
				<div role="menu" className="ui-menu">
					<a
						className="ui-menu-item"
						href="/account"
						role="menuitem"
						onClick={() => {
							setOpen(false);
							onAccount();
						}}
					>
						自分のアカウント
					</a>
					<a
						className="ui-menu-item"
						href="/login"
						role="menuitem"
						onClick={() => {
							setOpen(false);
							onLogout();
						}}
					>
						ログアウト
					</a>
				</div>
			)}
		</div>
	);
}
