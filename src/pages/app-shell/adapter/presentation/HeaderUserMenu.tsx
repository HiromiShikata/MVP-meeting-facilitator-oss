import { useState } from "react";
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
	const [open, setOpen] = useState(false);
	return (
		<div
			className={`account-menu${compact ? " account-menu-compact" : ""}`}
			style={{ marginLeft: "auto" }}
		>
			<button
				className="account-trigger"
				aria-label={compact ? userName : userName}
				type="button"
				onKeyDown={(event) => {
					if (event.key === "Escape") setOpen(false);
				}}
				onClick={() => setOpen(!open)}
			>
				{compact ? "◉" : `${userName} ▼`}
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
