import { useEffect, useRef, useState } from "react";
import LoginForm from "./adapter/presentation/LoginForm";
import TwoFactorLoginForm from "./adapter/presentation/TwoFactorLoginForm";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { ProductBrand } from "../../components/ui";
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
	const configRef = useRef(config);
	configRef.current = config;
	const [deferredChallengeToken, setDeferredChallengeToken] = useState<
		string | null
	>(null);
	const paidLayout = config?.paidSignUpEnabled === true;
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
	useEffect(() => {
		if (config === null || deferredChallengeToken === null) return;
		setDeferredChallengeToken(null);
		if (config.paidSignUpEnabled) {
			setError(null);
			setTwoFactorStep({ challengeToken: deferredChallengeToken });
			return;
		}
		enterSession().catch(() => setError("ログインに失敗しました"));
	}, [config, deferredChallengeToken]);
	const submitLogin = async (value: { email: string; password: string }) => {
		try {
			const result = await facilitatorApiClient<LoginResult>("/login", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(value),
			});
			const latestConfig = configRef.current;
			if (result.twoFactorRequired && result.challengeToken) {
				if (latestConfig === null) {
					setDeferredChallengeToken(result.challengeToken);
					return;
				}
				if (latestConfig.paidSignUpEnabled) {
					setError(null);
					setTwoFactorStep({ challengeToken: result.challengeToken });
					return;
				}
			}
			await enterSession();
		} catch {
			setError("ログインに失敗しました");
		}
	};
	return (
		<main
			className={paidLayout ? "public-main public-main-narrow" : "login-page"}
		>
			{paidLayout ? (
				<header className="public-header">
					<ProductBrand productName={productName} />
				</header>
			) : null}
			{!twoFactorShown ? (
				<LoginForm
					errorMessage={error}
					googleLogin={googleLogin}
					paidSignUpEnabled={paidSignUpEnabled}
					paidLayout={paidLayout}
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
		</main>
	);
}
