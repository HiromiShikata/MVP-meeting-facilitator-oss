import { Button, Input, Label, Alert } from "../../../../components/ui";
export type LoginFormProps = {
	onSubmit: (v: { email: string; password: string }) => void;
	errorMessage: string | null;
	googleLogin: boolean;
};
export default function LoginForm({
	onSubmit,
	errorMessage,
	googleLogin,
}: LoginFormProps) {
	return (
		<form
			className="login-form"
			aria-label="ログイン"
			onSubmit={(e) => {
				e.preventDefault();
				const f = new FormData(e.currentTarget);
				onSubmit({
					email: String(f.get("email") || ""),
					password: String(f.get("password") || ""),
				});
			}}
		>
			<h1>ログイン</h1>
			<Label htmlFor="email">メール</Label>
			<Input
				id="email"
				name="email"
				type="email"
				autoComplete="email"
				placeholder="メール"
				required
			/>
			<Label htmlFor="password">パスワード</Label>
			<Input
				id="password"
				name="password"
				type="password"
				autoComplete="current-password"
				placeholder="パスワード"
				required
			/>
			{errorMessage && <Alert>{errorMessage}</Alert>}
			<Button type="submit">ログイン</Button>
			{googleLogin && (
				<>
					<div className="login-separator">または</div>
					<Button
						type="button"
						data-oauth-path="/api/auth/google"
						onClick={() => {
							location.href = "/api/auth/google";
						}}
					>
						Google でログイン
					</Button>
				</>
			)}
		</form>
	);
}
