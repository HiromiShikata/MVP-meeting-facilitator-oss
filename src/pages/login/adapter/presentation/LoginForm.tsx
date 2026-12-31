import { Alert, Button, Input, Label } from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";

export type LoginFormProps = {
	onSubmit: (v: { email: string; password: string }) => void;
	errorMessage: string | null;
	googleLogin: boolean;
	ssoTenantSlug?: string | null;
	paidSignUpEnabled?: boolean;
	paidLayout?: boolean;
};

const readCredentials = (form: HTMLFormElement) => {
	const f = new FormData(form);
	return {
		email: String(f.get("email") || ""),
		password: String(f.get("password") || ""),
	};
};

export default function LoginForm({
	onSubmit,
	errorMessage,
	googleLogin,
	ssoTenantSlug = null,
	paidSignUpEnabled = false,
	paidLayout,
}: LoginFormProps) {
	// The form element is always the direct child of the page's main element and
	// its inputs keep their positions in both layouts, so a config switch does not
	// remount the inputs. Paid-only parts are placeholders (false) in the flag-OFF output.
	const paid = paidLayout ?? paidSignUpEnabled;
	const ssoPath =
		paid && ssoTenantSlug !== null
			? `/api/sso/${encodeURIComponent(ssoTenantSlug)}/start`
			: null;
	return (
		<form
			className={paid ? "form-stack ui-card" : "login-form"}
			aria-label="ログイン"
			onSubmit={(e) => {
				e.preventDefault();
				onSubmit(readCredentials(e.currentTarget));
			}}
		>
			{paid ? <h2 className="ui-card-title">ログイン</h2> : <h1>ログイン</h1>}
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
			{paid && <a href="/password-reset">パスワードを忘れた場合</a>}
			{paid && <a href="/signup">新規登録</a>}
			{errorMessage && <Alert>{errorMessage}</Alert>}
			<Button type="submit">ログイン</Button>
			{paid ? (
				<>
					{(googleLogin || ssoPath !== null) && (
						<div className="form-separator">または</div>
					)}
					{googleLogin && (
						<Button
							type="button"
							variant="secondary"
							data-oauth-path="/api/auth/google"
							onClick={() => {
								location.href = "/api/auth/google";
							}}
						>
							Google でログイン
						</Button>
					)}
					{ssoPath !== null && (
						<Button
							type="button"
							variant="secondary"
							data-sso-path={ssoPath}
							onClick={() => {
								location.href = ssoPath;
							}}
						>
							会社の SSO でログイン
						</Button>
					)}
				</>
			) : (
				googleLogin && (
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
				)
			)}
		</form>
	);
}
