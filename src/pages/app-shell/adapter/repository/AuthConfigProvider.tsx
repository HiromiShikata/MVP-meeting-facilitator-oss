import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { facilitatorApiClient } from "../../../../adapter/repository/http/facilitatorApiClient";
import {
	AuthConfigContext,
	paidSignUpOnAuthConfig,
	rememberPaidSignUpEnabled,
	type AuthConfig,
} from "../../../../components/ui/paidSignUpFlag";

export function AuthConfigProvider({
	children,
	config: fixedConfig,
}: {
	children: ReactNode;
	config?: AuthConfig;
}) {
	const [fetchedConfig, setFetchedConfig] = useState<AuthConfig | null>(null);
	useEffect(() => {
		if (fixedConfig !== undefined) return;
		facilitatorApiClient<{
			googleLogin?: boolean;
			paidSignUpEnabled?: boolean;
			paidSignUpInvited?: boolean;
		}>("/auth/config")
			.then((body) => {
				const paidSignUpEnabled = body.paidSignUpEnabled === true;
				rememberPaidSignUpEnabled(paidSignUpEnabled);
				setFetchedConfig({
					googleLogin: body.googleLogin === true,
					paidSignUpEnabled,
					paidSignUpInvited: body.paidSignUpInvited === true,
				});
			})
			.catch(() =>
				setFetchedConfig({ googleLogin: false, paidSignUpEnabled: false }),
			);
	}, []);
	const config = fixedConfig ?? fetchedConfig;
	useLayoutEffect(() => {
		if (config?.paidSignUpEnabled === true)
			document.documentElement.setAttribute("data-paid-sign-up", "on");
		else document.documentElement.removeAttribute("data-paid-sign-up");
	}, [config]);
	return (
		<AuthConfigContext.Provider value={config}>
			{children}
		</AuthConfigContext.Provider>
	);
}

export const paidSignUpOnStory = (Story: () => ReactNode) => (
	<AuthConfigProvider config={paidSignUpOnAuthConfig}>
		<Story />
	</AuthConfigProvider>
);
