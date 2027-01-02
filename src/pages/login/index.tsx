import { useEffect, useState } from "react";
import LoginForm from "./adapter/presentation/LoginForm";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
export type LoginPageProps = Record<string, never>;
export default function LoginPage(_props: LoginPageProps) {
	const [error, setError] = useState<string | null>(null);
	const [googleLogin, setGoogleLogin] = useState(false);
	useEffect(() => {
		facilitatorApiClient<{ googleLogin: boolean }>("/auth/config")
			.then((config) => setGoogleLogin(config.googleLogin))
			.catch(() => setGoogleLogin(false));
	}, []);
	return (
		<main className="login-page">
			<LoginForm
				errorMessage={error}
				googleLogin={googleLogin}
				onSubmit={async (value) => {
					try {
						await facilitatorApiClient("/login", {
							method: "POST",
							headers: { "content-type": "application/json" },
							body: JSON.stringify(value),
						});
						const session = await facilitatorApiClient<{ tenantSlug: string }>(
							"/me",
						);
						location.href = `/${session.tenantSlug}/meetings?q=&status=&organization=`;
					} catch {
						setError("ログインに失敗しました");
					}
				}}
			/>
		</main>
	);
}
