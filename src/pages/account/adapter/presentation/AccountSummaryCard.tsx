import { useState } from "react";
export type AccountSummaryCardProps = {
	name: string;
	email: string;
	passwordChangeAvailable: boolean;
	onSave?: (value: { name: string; email: string }) => void;
	onPasswordChange?: (value: {
		currentPassword: string;
		password: string;
	}) => void;
	onLogout?: () => void;
};
export default function AccountSummaryCard({
	name,
	email,
	passwordChangeAvailable,
	onSave,
	onPasswordChange,
	onLogout,
}: AccountSummaryCardProps) {
	const [currentPassword, setCurrentPassword] = useState("");
	const [password, setPassword] = useState("");
	const [accountName, setAccountName] = useState(name);
	const [accountEmail, setAccountEmail] = useState(email);
	return (
		<section className="account-form">
			<span className="visually-hidden">{name}</span>
			<span className="visually-hidden">{email}</span>
			<label
				className="ui-label"
				htmlFor="account-name"
				style={{ display: "grid" }}
			>
				氏名
				<input
					id="account-name"
					value={accountName}
					onChange={(event) => setAccountName(event.target.value)}
				/>
			</label>
			<label
				className="ui-label"
				htmlFor="account-email"
				style={{ display: "grid" }}
			>
				メール
				<input
					id="account-email"
					type="email"
					value={accountEmail}
					onChange={(event) => setAccountEmail(event.target.value)}
				/>
			</label>
			{passwordChangeAvailable && password && (
				<label
					className="ui-label"
					htmlFor="account-current-password"
					style={{ display: "grid" }}
				>
					現在のパスワード
					<input
						id="account-current-password"
						type="password"
						value={currentPassword}
						onChange={(event) => setCurrentPassword(event.target.value)}
					/>
				</label>
			)}
			{passwordChangeAvailable && (
				<label
					className="ui-label"
					htmlFor="account-password"
					style={{ display: "grid" }}
				>
					パスワードの変更
					<input
						id="account-password"
						type="password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
					/>
				</label>
			)}
			<div className="actions">
				<button
					type="button"
					onClick={() => {
						onSave?.({ name: accountName, email: accountEmail });
						if (password && currentPassword)
							onPasswordChange?.({ currentPassword, password });
					}}
				>
					保存
				</button>
				<button type="button" onClick={() => onLogout?.()}>
					ログアウト
				</button>
			</div>
		</section>
	);
}
