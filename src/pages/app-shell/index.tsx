import { parseAppRoute } from "./domain/appRoute";
import AppShellPage from "./AppShellPage";
import InvitationAcceptPage from "../invitation-accept";
import LoginPage from "../login";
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
	if (route.screen === "login") return <LoginPage />;
	if (route.screen === "invitationAccept")
		return <InvitationAcceptPage token={route.token} />;
	return <AppShellPage route={route} />;
}
