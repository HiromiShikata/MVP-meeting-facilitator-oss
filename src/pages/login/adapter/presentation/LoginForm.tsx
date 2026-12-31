import {
	Alert,
	Button,
	Input,
	Label,
	SectionCard,
} from "../../../../components/ui";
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
	if (!(paidLayout ?? paidSignUpEnabled))
		return (
			<BaseLoginForm
				onSubmit={onSubmit}
				errorMessage={errorMessage}
				googleLogin={googleLogin}
			/>
		);
	const ssoPath =
		ssoTenantSlug === null || !paidSignUpEnabled
			? null
			: `/api/sso/${encodeURIComponent(ssoTenantSlug)}/start`;
	return (
		<SectionCard title="ログイン">
			<form
				className="form-stack"
				aria-label="ログイン"
				onSubmit={(e) => {
					e.preventDefault();
					onSubmit(readCredentials(e.currentTarget));
				}}
			>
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
				{paidSignUpEnabled && (
					<a href="/password-reset">パスワードを忘れた場合</a>
				)}
				{paidSignUpEnabled && <a href="/signup">新規登録</a>}
				{errorMessage && <Alert>{errorMessage}</Alert>}
				<Button type="submit">ログイン</Button>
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
			</form>
		</SectionCard>
	);
}

function BaseLoginForm({
	onSubmit,
	errorMessage,
	googleLogin,
}: {
	onSubmit: (v: { email: string; password: string }) => void;
	errorMessage: string | null;
	googleLogin: boolean;
}) {
	return (
		<form
			className="login-form"
			aria-label="ログイン"
			onSubmit={(e) => {
				e.preventDefault();
				onSubmit(readCredentials(e.currentTarget));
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
