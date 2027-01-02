import { useEffect, useState } from "react";
import { PageHeading } from "../../components/ui";
import SsoLoadStatus from "./adapter/presentation/SsoLoadStatus";
import SsoSettingsForm, {
	type SsoEndpointUrls,
} from "./adapter/presentation/SsoSettingsForm";
import {
	getCurrentTenantSlug,
	getIdentityProvider,
	saveIdentityProvider,
} from "./adapter/repository/identityProviderApi";
import type {
	IdentityProviderInput,
	IdentityProviderView,
} from "./domain/identityProvider";
import { oidcRedirectUrl } from "./domain/oidcRedirectUrl";
import { samlEndpointUrls } from "./domain/samlEndpointUrls";
import { useDocumentTitle } from "../useDocumentTitle";

export type SettingsSsoPageProps = Record<string, never>;

type LoadView =
	| { kind: "loading" }
	| { kind: "failed" }
	| { kind: "forbidden" }
	| {
			kind: "ready";
			endpoints: SsoEndpointUrls;
			initial: IdentityProviderView | null;
	  };

const failureKind = (error: unknown): "failed" | "forbidden" =>
	error instanceof Error && error.message === "403" ? "forbidden" : "failed";

export default function SettingsSsoPage(_props: SettingsSsoPageProps) {
	useDocumentTitle("SSO の設定");
	const [view, setView] = useState<LoadView>({ kind: "loading" });
	const [errorMessage, setErrorMessage] = useState<string | null>(null);

	useEffect(() => {
		Promise.all([
			getCurrentTenantSlug(),
			getIdentityProvider().catch((error: unknown) => {
				if (error instanceof Error && error.message === "404") return null;
				throw error;
			}),
		])
			.then(([session, provider]) => {
				setView({
					kind: "ready",
					endpoints: {
						...samlEndpointUrls(location.origin, session.tenantSlug),
						redirectUri: oidcRedirectUrl(location.origin),
					},
					initial: provider,
				});
			})
			.catch((error: unknown) => setView({ kind: failureKind(error) }));
	}, []);

	if (view.kind !== "ready")
		return (
			<>
				<PageHeading title="SSO の設定" />
				<SsoLoadStatus
					status={view.kind === "loading" ? "loading" : view.kind}
				/>
			</>
		);

	return (
		<>
			<PageHeading title="SSO の設定" />
			<SsoSettingsForm
				initial={view.initial}
				errorMessage={errorMessage}
				endpoints={view.endpoints}
				onSave={(input: IdentityProviderInput) => {
					saveIdentityProvider(input)
						.then((saved) => {
							setErrorMessage(null);
							setView((current) =>
								current.kind === "ready"
									? { ...current, initial: saved }
									: current,
							);
						})
						.catch((error: unknown) =>
							setErrorMessage(
								failureKind(error) === "forbidden"
									? "SSO の設定を変更する権限がありません"
									: "接続を保存できませんでした",
							),
						);
				}}
			/>
		</>
	);
}
