import type { TermsDocumentKind } from "../../../domain/entity/TermsDocument";
import type { SignUpStep } from "../../sign-up/domain/SignUp";
import {
	TERMS_DOCUMENT_KIND_BY_PATH,
	TERMS_DOCUMENT_PATH_BY_KIND,
} from "../../terms-document/domain/termsDocumentCatalog";
export type PublicAppRoute =
	| { screen: "login" }
	| { screen: "invitationAccept"; token: string }
	| { screen: "pricing" }
	| { screen: "signUp"; step: SignUpStep }
	| { screen: "passwordReset" }
	| { screen: "termsDocument"; kind: TermsDocumentKind };
export type ShellSettingsScreen =
	| "settingsBilling"
	| "settingsDataExport"
	| "settingsSecurity"
	| "settingsSso"
	| "settingsAuditLog";
const SHELL_SETTINGS_SCREEN_BY_SEGMENT = {
	billing: "settingsBilling",
	"data-export": "settingsDataExport",
	security: "settingsSecurity",
	sso: "settingsSso",
	"audit-log": "settingsAuditLog",
} as const satisfies Record<string, ShellSettingsScreen>;
const SIGN_UP_PATH_BY_STEP = {
	account: "/signup",
	emailVerification: "/verify-email",
	confirmation: "/signup/confirm",
} as const satisfies Record<SignUpStep, string>;
export type AppRoute = PublicAppRoute | ShellAppRoute;
export type ShellAppRoute =
	| { screen: "account" }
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
	| { screen: ShellSettingsScreen; tenantSlug: string }
	| { screen: "notFound" };
function parsePublicRoute(pathname: string): PublicAppRoute | null {
	if (pathname === "/" || pathname === "/login") return { screen: "login" };
	const invitation = pathname.match(/^\/invitations\/([^/]+)$/);
	if (invitation)
		return {
			screen: "invitationAccept",
			token: decodeURIComponent(invitation[1]),
		};
	if (pathname === "/pricing") return { screen: "pricing" };
	if (pathname === "/signup") return { screen: "signUp", step: "account" };
	if (pathname === "/verify-email")
		return { screen: "signUp", step: "emailVerification" };
	if (pathname === "/signup/confirm")
		return { screen: "signUp", step: "confirmation" };
	if (pathname === "/password-reset") return { screen: "passwordReset" };
	if (pathname in TERMS_DOCUMENT_KIND_BY_PATH)
		return {
			screen: "termsDocument",
			kind: TERMS_DOCUMENT_KIND_BY_PATH[
				pathname as keyof typeof TERMS_DOCUMENT_KIND_BY_PATH
			],
		};
	return null;
}
export function parseAppRoute(pathname: string, search: string): AppRoute {
	if (!search && pathname.includes("?")) {
		const [path, query] = pathname.split("?", 2);
		pathname = path;
		search = `?${query}`;
	}
	const publicRoute = parsePublicRoute(pathname);
	if (publicRoute) return publicRoute;
	if (pathname === "/account") return { screen: "account" };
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
	const shellSettings = pathname.match(
		/^\/([^/]+)\/settings\/(billing|data-export|security|sso|audit-log)$/,
	);
	if (shellSettings)
		return {
			screen:
				SHELL_SETTINGS_SCREEN_BY_SEGMENT[
					shellSettings[2] as keyof typeof SHELL_SETTINGS_SCREEN_BY_SEGMENT
				],
			tenantSlug: decodeURIComponent(shellSettings[1]),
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
export type PaidSignUpRouteGate = "loading" | "notFound" | "show";

export function isPublicAppRoute(route: AppRoute): route is PublicAppRoute {
	switch (route.screen) {
		case "login":
		case "invitationAccept":
		case "pricing":
		case "signUp":
		case "passwordReset":
		case "termsDocument":
			return true;
		default:
			return false;
	}
}

export function paidSignUpRouteGate(
	route: AppRoute,
	paidSignUpEnabled: boolean | null,
): PaidSignUpRouteGate {
	if (!isPaidOnlyRoute(route)) return "show";
	if (paidSignUpEnabled === null) return "loading";
	return paidSignUpEnabled ? "show" : "notFound";
}
export function isStopExemptRoute(route: AppRoute): boolean {
	switch (route.screen) {
		case "account":
		case "settingsBilling":
		case "settingsDataExport":
			return true;
		default:
			return false;
	}
}
export function isPaidOnlyRoute(route: AppRoute): boolean {
	switch (route.screen) {
		case "signUp":
		case "pricing":
		case "passwordReset":
		case "termsDocument":
		case "settingsBilling":
		case "settingsDataExport":
		case "settingsSecurity":
		case "settingsSso":
		case "settingsAuditLog":
			return true;
		default:
			return false;
	}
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
		case "settingsBilling":
			return `/${route.tenantSlug}/settings/billing`;
		case "settingsDataExport":
			return `/${route.tenantSlug}/settings/data-export`;
		case "settingsSecurity":
			return `/${route.tenantSlug}/settings/security`;
		case "settingsSso":
			return `/${route.tenantSlug}/settings/sso`;
		case "settingsAuditLog":
			return `/${route.tenantSlug}/settings/audit-log`;
		case "pricing":
			return "/pricing";
		case "signUp":
			return SIGN_UP_PATH_BY_STEP[route.step];
		case "passwordReset":
			return "/password-reset";
		case "termsDocument":
			return TERMS_DOCUMENT_PATH_BY_KIND[route.kind];
		default:
			return "/";
	}
}
