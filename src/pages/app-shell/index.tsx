import {
	isPublicAppRoute,
	parseAppRoute,
	paidSignUpRouteGate,
} from "./domain/appRoute";
import { usePaidSignUpEnabled } from "./adapter/repository/usePaidSignUpEnabled";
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
	const paidSignUpEnabled = usePaidSignUpEnabled();
	useEffect(() => {
		const update = () =>
			setRoute(parseAppRoute(location.pathname, location.search));
		window.addEventListener("popstate", update);
		return () => window.removeEventListener("popstate", update);
	}, []);
	if (route.screen === "login") return <LoginPage />;
	if (route.screen === "invitationAccept")
		return <InvitationAcceptPage token={route.token} />;
	if (route.screen === "notFound") return <UnknownAddressPage />;
	if (!isPublicAppRoute(route)) return <AppShellPage route={route} />;
	const gate = paidSignUpRouteGate(route, paidSignUpEnabled);
	if (gate === "loading")
		return (
			<PublicStatusPage
				productName={productName}
				title="読み込み中"
				isLoading
			/>
		);
	if (gate === "notFound") return <UnknownAddressPage />;
	if (route.screen === "pricing")
		return <PricingPage productName={productName} />;
	if (route.screen === "signUp") return <SignUpPage step={route.step} />;
	if (route.screen === "passwordReset") return <PasswordResetPage />;
	return <TermsDocumentPage productName={productName} kind={route.kind} />;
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
