import { describe, expect, it } from "vitest";
import { RESERVED_TENANT_SLUGS } from "../../../domain/entity/ReservedTenantSlug";
import {
	buildAppPath,
	isPaidOnlyRoute,
	isStopExemptRoute,
	paidSignUpRouteGate,
	parseAppRoute,
} from "./appRoute";

describe("paid SaaS public routes", () => {
	it.each([
		["/pricing", { screen: "pricing" }],
		["/signup", { screen: "signUp", step: "account" }],
		["/verify-email", { screen: "signUp", step: "emailVerification" }],
		["/signup/confirm", { screen: "signUp", step: "confirmation" }],
		["/terms", { screen: "termsDocument", kind: "termsOfService" }],
		["/privacy", { screen: "termsDocument", kind: "privacyPolicy" }],
		[
			"/legal/commercial-transactions",
			{ screen: "termsDocument", kind: "specifiedCommercialTransactions" },
		],
		["/password-reset", { screen: "passwordReset" }],
	] as const)("parses %s without a tenant", (pathname, expected) =>
		expect(parseAppRoute(pathname, "")).toEqual(expected),
	);
	it.each([
		["pricing", { screen: "pricing" }],
		["signup", { screen: "signUp", step: "account" }],
		["verify-email", { screen: "signUp", step: "emailVerification" }],
		["signup/confirm", { screen: "signUp", step: "confirmation" }],
		["terms", { screen: "termsDocument", kind: "termsOfService" }],
		["privacy", { screen: "termsDocument", kind: "privacyPolicy" }],
		[
			"legal/commercial-transactions",
			{ screen: "termsDocument", kind: "specifiedCommercialTransactions" },
		],
		["password-reset", { screen: "passwordReset" }],
	] as const)("builds /%s back from its route", (path, route) =>
		expect(buildAppPath(route)).toBe(`/${path}`),
	);
});

describe("paid SaaS tenant settings routes", () => {
	const cases = [
		[
			"/kakuu/settings/billing",
			{ screen: "settingsBilling", tenantSlug: "kakuu" },
		],
		[
			"/kakuu/settings/data-export",
			{ screen: "settingsDataExport", tenantSlug: "kakuu" },
		],
		[
			"/kakuu/settings/security",
			{ screen: "settingsSecurity", tenantSlug: "kakuu" },
		],
		["/kakuu/settings/sso", { screen: "settingsSso", tenantSlug: "kakuu" }],
		[
			"/kakuu/settings/audit-log",
			{ screen: "settingsAuditLog", tenantSlug: "kakuu" },
		],
	] as const;
	it.each(cases)("parses %s", (pathname, expected) =>
		expect(parseAppRoute(pathname, "")).toEqual(expected),
	);
	it.each(cases)("builds %s", (pathname, route) =>
		expect(buildAppPath(route)).toBe(pathname),
	);
});

describe("fixed route words win over a tenant slug", () => {
	it.each([
		["/pricing", { screen: "pricing" }],
		["/terms", { screen: "termsDocument", kind: "termsOfService" }],
		["/login", { screen: "login" }],
		["/account", { screen: "account" }],
		["/admin/tenants", { screen: "adminTenants" }],
	] as const)("keeps %s on its fixed screen", (pathname, expected) =>
		expect(parseAppRoute(pathname, "")).toEqual(expected),
	);
	it("keeps a tenant named after a fixed word on its tenant screens", () =>
		expect(parseAppRoute("/pricing/settings/billing", "")).toEqual({
			screen: "settingsBilling",
			tenantSlug: "pricing",
		}));
});

describe("reserved tenant slugs", () => {
	const fixedFirstSegments = [
		"/login",
		"/account",
		"/invitations/invitation-token",
		"/admin/tenants",
		"/pricing",
		"/signup",
		"/signup/confirm",
		"/verify-email",
		"/terms",
		"/privacy",
		"/legal/commercial-transactions",
		"/password-reset",
	];
	it.each(fixedFirstSegments)(
		"reserves the first segment of %s",
		(pathname) => {
			const firstSegment = pathname.split("/")[1];
			expect(RESERVED_TENANT_SLUGS).toContain(firstSegment);
		},
	);
});

describe("paid-only shell screens", () => {
	it.each([
		["/kakuu/settings/billing", true],
		["/kakuu/settings/data-export", true],
		["/kakuu/settings/sso", true],
		["/kakuu/settings/audit-log", true],
		["/kakuu/meetings", false],
		["/account", false],
		["/kakuu/settings/security", true],
		["/pricing", true],
		["/signup", true],
		["/password-reset", true],
		["/terms", true],
		["/login", false],
	])("marks %s as paid-only: %s", (pathname, expected) =>
		expect(isPaidOnlyRoute(parseAppRoute(pathname, ""))).toBe(expected),
	);
});

describe("paid sign-up public route gate", () => {
	it.each([
		["/signup", null, "loading"],
		["/signup", false, "notFound"],
		["/signup", true, "show"],
		["/verify-email", false, "notFound"],
		["/signup/confirm", true, "show"],
		["/pricing", null, "loading"],
		["/pricing", false, "notFound"],
		["/pricing", true, "show"],
		["/password-reset", null, "loading"],
		["/password-reset", false, "notFound"],
		["/password-reset", true, "show"],
		["/terms", false, "notFound"],
		["/terms", true, "show"],
		["/kakuu/settings/security", null, "loading"],
		["/kakuu/settings/security", false, "notFound"],
		["/kakuu/settings/security", true, "show"],
		["/kakuu/settings/billing", false, "notFound"],
		["/kakuu/settings/billing", true, "show"],
		["/login", false, "show"],
		["/kakuu/meetings", false, "show"],
	] as const)("gates %s with enabled=%s as %s", (pathname, enabled, expected) =>
		expect(paidSignUpRouteGate(parseAppRoute(pathname, ""), enabled)).toBe(
			expected,
		),
	);
});

describe("routes that stay reachable for a stopped tenant", () => {
	it.each([
		["/kakuu/settings/billing", true],
		["/kakuu/settings/data-export", true],
		["/kakuu/meetings", false],
		["/kakuu/settings/sso", false],
		["/kakuu/settings/security", false],
		["/account", true],
	])("exempts %s from the stop screen: %s", (pathname, expected) =>
		expect(isStopExemptRoute(parseAppRoute(pathname, ""))).toBe(expected),
	);
});
