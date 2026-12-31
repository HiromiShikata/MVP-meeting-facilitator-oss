import { useState } from "react";
import LoginForm from "./adapter/presentation/LoginForm";
import TwoFactorLoginForm from "./adapter/presentation/TwoFactorLoginForm";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { PublicPageLayout } from "../../components/ui";
import { useAuthConfig } from "../../components/ui/paidSignUpFlag";
import { productName } from "../../domain/productName";
import { useDocumentTitle } from "../useDocumentTitle";
export type LoginPageProps = Record<string, never>;
type LoginResult = {
	ok: true;
	twoFactorRequired?: boolean;
	challengeToken?: string;
};
const enterSession = async () => {
	const session = await facilitatorApiClient<{ tenantSlug: string }>("/me");
	location.href = `/${session.tenantSlug}/meetings?q=&status=&organization=`;
};
export default function LoginPage(_props: LoginPageProps) {
	const [error, setError] = useState<string | null>(null);
	const config = useAuthConfig();
	const paidLayout = config === null || config.paidSignUpEnabled;
	const paidSignUpEnabled = config?.paidSignUpEnabled === true;
	const googleLogin = config?.googleLogin === true;
	const [twoFactorStep, setTwoFactorStep] = useState<{
		challengeToken: string | null;
	} | null>(() =>
		new URLSearchParams(location.search).get("twoFactor") === "1"
			? { challengeToken: null }
			: null,
	);
	const ssoTenantSlug = new URLSearchParams(location.search).get("tenant");
	const twoFactorShown = twoFactorStep !== null && paidSignUpEnabled;
	useDocumentTitle(twoFactorShown ? "二要素認証" : "ログイン");
	const submitLogin = async (value: { email: string; password: string }) => {
		try {
			const result = await facilitatorApiClient<LoginResult>("/login", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(value),
			});
			if (
				paidSignUpEnabled &&
				result.twoFactorRequired &&
				result.challengeToken
			) {
				setError(null);
				setTwoFactorStep({ challengeToken: result.challengeToken });
				return;
			}
			await enterSession();
		} catch {
			setError("ログインに失敗しました");
		}
	};
	if (!paidLayout)
		return (
			<main className="login-page">
				<LoginForm
					errorMessage={error}
					googleLogin={googleLogin}
					paidLayout={false}
					onSubmit={submitLogin}
				/>
			</main>
		);
	return (
		<PublicPageLayout productName={productName} width="narrow">
			{!twoFactorShown ? (
				<LoginForm
					errorMessage={error}
					googleLogin={googleLogin}
					paidSignUpEnabled={paidSignUpEnabled}
					paidLayout
					ssoTenantSlug={ssoTenantSlug}
					onSubmit={submitLogin}
				/>
			) : (
				<TwoFactorLoginForm
					errorMessage={error}
					onSubmit={async (code) => {
						try {
							await facilitatorApiClient("/login/two-factor", {
								method: "POST",
								headers: { "content-type": "application/json" },
								body: JSON.stringify(
									twoFactorStep.challengeToken === null
										? { code }
										: { challengeToken: twoFactorStep.challengeToken, code },
								),
							});
							await enterSession();
						} catch {
							setError("認証コードが正しくないか、期限が切れています");
						}
					}}
				/>
			)}
		</PublicPageLayout>
	);
}
