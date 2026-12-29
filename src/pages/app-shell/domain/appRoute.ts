export type AppRoute =
	| { screen: "login" }
	| { screen: "account" }
	| { screen: "invitationAccept"; token: string }
	| { screen: "settingsOrganizations"; tenantSlug: string }
	| {
			screen: "settingsUsers";
			tenantSlug: string;
			q?: string;
			organization?: string;
	  }
	| { screen: "settingsUserDetail"; tenantSlug: string; userId: string }
	| { screen: "settingsRoles"; tenantSlug: string }
	| { screen: "settingsRoleDetail"; tenantSlug: string; roleId: string }
	| { screen: "settingsTenant"; tenantSlug: string }
	| { screen: "adminTenants" }
	| { screen: "adminTenantDetail"; slug: string }
	| {
			screen: "meetings";
			tenantSlug: string;
			q: string;
			status: string;
			organization: string;
	  }
	| {
			screen: "meetingDetail";
			tenantSlug: string;
			meetingId: string;
			tab: "minutes" | "transcript" | "consents";
			q?: string;
	  }
	| { screen: "facilitators"; tenantSlug: string }
	| {
			screen: "facilitatorDetail";
			tenantSlug: string;
			facilitatorId: string;
			tab: "basic" | "lines" | "facilitation" | "meetings";
	  }
	| { screen: "notFound" };
export function parseAppRoute(pathname: string, search: string): AppRoute {
	if (!search && pathname.includes("?")) {
		const [path, query] = pathname.split("?", 2);
		pathname = path;
		search = `?${query}`;
	}
	if (pathname === "/" || pathname === "/login") return { screen: "login" };
	if (pathname === "/account") return { screen: "account" };
	const invitation = pathname.match(/^\/invitations\/([^/]+)$/);
	if (invitation)
		return {
			screen: "invitationAccept",
			token: decodeURIComponent(invitation[1]),
		};
	if (pathname === "/admin/tenants") return { screen: "adminTenants" };
	const detail = pathname.match(/^\/admin\/tenants\/([^/]+)$/);
	if (detail)
		return { screen: "adminTenantDetail", slug: decodeURIComponent(detail[1]) };
	const meetingList = pathname.match(/^\/([^/]+)\/meetings$/);
	if (meetingList) {
		const query = new URLSearchParams(search);
		return {
			screen: "meetings",
			tenantSlug: decodeURIComponent(meetingList[1]),
			q: query.get("q") ?? "",
			status: query.get("status") ?? "",
			organization: query.get("organization") ?? "",
		};
	}
	const meetingDetail = pathname.match(
		/^\/([^/]+)\/meetings\/([^/]+)\/(minutes|transcript|consents)$/,
	);
	if (meetingDetail) {
		const query = new URLSearchParams(search);
		return {
			screen: "meetingDetail",
			tenantSlug: decodeURIComponent(meetingDetail[1]),
			meetingId: decodeURIComponent(meetingDetail[2]),
			tab: meetingDetail[3] as "minutes" | "transcript" | "consents",
			...(query.has("q") ? { q: query.get("q") ?? "" } : {}),
		};
	}
	const facilitatorList = pathname.match(/^\/([^/]+)\/facilitators$/);
	if (facilitatorList)
		return {
			screen: "facilitators",
			tenantSlug: decodeURIComponent(facilitatorList[1]),
		};
	const facilitatorDetail = pathname.match(
		/^\/([^/]+)\/facilitators\/([^/]+)\/(basic|lines|facilitation|meetings)$/,
	);
	if (facilitatorDetail)
		return {
			screen: "facilitatorDetail",
			tenantSlug: decodeURIComponent(facilitatorDetail[1]),
			facilitatorId: decodeURIComponent(facilitatorDetail[2]),
			tab: facilitatorDetail[3] as
				| "basic"
				| "lines"
				| "facilitation"
				| "meetings",
		};
	const match = pathname.match(
		/^\/([^/]+)\/settings\/(organizations|users|roles|tenant)(?:\/([^/]+))?$/,
	);
	if (!match) return { screen: "notFound" };
	const tenantSlug = decodeURIComponent(match[1]);
	const query = new URLSearchParams(search);
	if (match[2] === "organizations")
		return { screen: "settingsOrganizations", tenantSlug };
	if (match[2] === "tenant") return { screen: "settingsTenant", tenantSlug };
	if (match[2] === "users" && match[3])
		return {
			screen: "settingsUserDetail",
			tenantSlug,
			userId: decodeURIComponent(match[3]),
		};
	if (match[2] === "users")
		return {
			screen: "settingsUsers",
			tenantSlug,
			...(query.has("q") ? { q: query.get("q") ?? "" } : {}),
			...(query.has("organization")
				? { organization: query.get("organization") ?? "" }
				: {}),
		};
	if (match[2] === "roles" && match[3])
		return {
			screen: "settingsRoleDetail",
			tenantSlug,
			roleId: decodeURIComponent(match[3]),
		};
	if (match[2] === "roles") return { screen: "settingsRoles", tenantSlug };
	return { screen: "notFound" };
}
export function buildAppPath(route: AppRoute): string {
	switch (route.screen) {
		case "login":
			return "/login";
		case "account":
			return "/account";
		case "invitationAccept":
			return `/invitations/${encodeURIComponent(route.token)}`;
		case "adminTenants":
			return "/admin/tenants";
		case "adminTenantDetail":
			return `/admin/tenants/${encodeURIComponent(route.slug)}`;
		case "meetings":
			return `/${route.tenantSlug}/meetings?${new URLSearchParams({ q: route.q, status: route.status, organization: route.organization }).toString()}`;
		case "meetingDetail":
			return `/${route.tenantSlug}/meetings/${route.meetingId}/${route.tab}${route.q ? `?q=${encodeURIComponent(route.q)}` : ""}`;
		case "facilitators":
			return `/${route.tenantSlug}/facilitators`;
		case "facilitatorDetail":
			return `/${route.tenantSlug}/facilitators/${route.facilitatorId}/${route.tab}`;
		case "settingsOrganizations":
			return `/${route.tenantSlug}/settings/organizations`;
		case "settingsTenant":
			return `/${route.tenantSlug}/settings/tenant`;
		case "settingsUserDetail":
			return `/${route.tenantSlug}/settings/users/${encodeURIComponent(route.userId)}`;
		case "settingsRoleDetail":
			return `/${route.tenantSlug}/settings/roles/${encodeURIComponent(route.roleId)}`;
		case "settingsUsers": {
			const query = new URLSearchParams();
			if (route.q !== undefined) query.set("q", route.q);
			if (route.organization !== undefined)
				query.set("organization", route.organization);
			const value = query.toString();
			return `/${route.tenantSlug}/settings/users${value ? `?${value}` : ""}`;
		}
		case "settingsRoles":
			return `/${route.tenantSlug}/settings/roles`;
		default:
			return "/";
	}
}
