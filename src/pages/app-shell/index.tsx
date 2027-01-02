import {
	isPublicAppRoute,
	parseAppRoute,
	paidSignUpRouteGate,
	type AppRoute,
} from "./domain/appRoute";
import { AuthConfigProvider } from "./adapter/repository/AuthConfigProvider";
import { useAuthConfig } from "../../components/ui/paidSignUpFlag";
import AppShellPage from "./AppShellPage";
import { useSessionRead } from "./adapter/repository/useSessionRead";
import PublicStatusPage from "./adapter/presentation/PublicStatusPage";
import InvitationAcceptPage from "../invitation-accept";
import LoginPage from "../login";
import PasswordResetPage from "../password-reset";
import { PricingPage } from "../pricing";
import { SignUpPage } from "../sign-up";
import { TermsDocumentPage } from "../terms-document";
import { productName } from "../../domain/productName";
import { useEffect, useState } from "react";
export function AppRouter() {
	const [route, setRoute] = useState(() =>
		parseAppRoute(location.pathname, location.search),
	);
	useEffect(() => {
		const update = () =>
			setRoute(parseAppRoute(location.pathname, location.search));
		window.addEventListener("popstate", update);
		return () => window.removeEventListener("popstate", update);
	}, []);
	if (route.screen === "login")
		return (
			<AuthConfigProvider>
				<LoginPage />
			</AuthConfigProvider>
		);
	if (route.screen === "invitationAccept")
		return <InvitationAcceptPage token={route.token} />;
	if (route.screen !== "notFound" && !isPublicAppRoute(route))
		return <AppShellPage route={route} />;
	return (
		<AuthConfigProvider>
			<PublicRoute route={route} />
		</AuthConfigProvider>
	);
}

function PublicRoute({ route }: { route: AppRoute }) {
	const config = useAuthConfig();
	if (config === null) return <p>読み込み中</p>;
	if (route.screen === "notFound")
		return config.paidSignUpEnabled ? (
			<UnknownAddressPage />
		) : (
			<AppShellPage route={route} />
		);
	if (paidSignUpRouteGate(route, config.paidSignUpEnabled) === "notFound")
		return <AppShellPage route={{ screen: "notFound" }} />;
	if (route.screen === "pricing")
		return <PricingPage productName={productName} />;
	if (route.screen === "signUp") return <SignUpPage step={route.step} />;
	if (route.screen === "passwordReset") return <PasswordResetPage />;
	if (route.screen === "termsDocument")
		return <TermsDocumentPage productName={productName} kind={route.kind} />;
	return <AppShellPage route={{ screen: "notFound" }} />;
}

function UnknownAddressPage() {
	const { session, loading } = useSessionRead();
	const pathTenantSlug = decodeURIComponent(
		location.pathname.split("/")[1] ?? "",
	);
	if (!loading && session !== null && session.tenantSlug === pathTenantSlug)
		return <AppShellPage route={{ screen: "notFound" }} />;
	return (
		<PublicStatusPage
			productName={productName}
			title="ページが見つかりません"
			link={{ href: "/login", label: "ログインへ" }}
		/>
	);
}
