import { Hono } from "hono";
import { OrganizationCsvImport } from "../../../domain/usecase/OrganizationCsvImport";
import { organizationParentName } from "../../../domain/entity/OrganizationParentName";
import type { PermissionKey } from "../../../domain/entity/Permission";
import { errorResponse } from "./auth";
import type { AuthenticatedCurrent } from "./grantAuthorization";
import type { FacilitatorDeps } from "./restTypes";
export function createOrganizationRoutes(
	deps: FacilitatorDeps,
	auth: ReturnType<typeof import("./auth").createAuth>,
) {
	const routes = new Hono();
	const visibleOrganizations = async (
		current: AuthenticatedCurrent,
		permissions: readonly PermissionKey[],
	) => {
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		const visibleIds = await Promise.all(
			permissions.map((permission) =>
				auth.permittedOrganizationIds(current, permission),
			),
		);
		if (visibleIds.includes(null)) return organizations;
		const visible = new Set(visibleIds.flatMap((ids) => ids ?? []));
		return organizations.filter((organization) => visible.has(organization.id));
	};
	routes.get("/", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (
			!(await auth.permitted(current, "manageOrganizations")) &&
			!(await auth.permitted(current, "inviteAndManageUsers"))
		)
			return errorResponse(context, "forbidden");
		const organizations = await visibleOrganizations(current, [
			"manageOrganizations",
			"inviteAndManageUsers",
		]);
		const users = await deps.users.listByTenant(current.tenant.id);
		return context.json({
			organizations: organizations.map((organization) => ({
				...organization,
				memberCount: users.filter(
					(user) => user.organizationId === organization.id,
				).length,
			})),
		});
	});
	routes.get("/csv", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageOrganizations")))
			return errorResponse(context, "forbidden");
		const escapeCsvFormula = (value: string) =>
			/^[=+\-@]/.test(value) ? `'${value}` : value;
		const organizations = await visibleOrganizations(current, [
			"manageOrganizations",
		]);
		return new Response(
			[
				"組織名,親の組織名",
				...organizations.map(
					(organization) =>
						`${escapeCsvFormula(organization.name)},${escapeCsvFormula(organizationParentName(organization, organizations))}`,
				),
			].join("\n"),
			{ headers: { "content-type": "text/csv; charset=utf-8" } },
		);
	});
	routes.post("/csv", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageOrganizations")))
			return errorResponse(context, "forbidden");
		const text = await context.req.text();
		if (context.req.query("dryRun") === "true") {
			const result = await OrganizationCsvImport(
				{
					organizations: {
						listByTenant: (tenantId) =>
							deps.organizations.listByTenant(tenantId),
						replaceAllByTenant: async () => undefined,
					},
				},
				{ tenantId: current.tenant.id, csvText: text },
			);
			return context.json(
				result.ok
					? { importedCount: 0, validRows: [], errors: [] }
					: { ...result, importedCount: 0, validRows: [] },
			);
		}
		const result = await OrganizationCsvImport(
			{ organizations: deps.organizations },
			{ tenantId: current.tenant.id, csvText: text },
		);
		if (!result.ok) return context.json(result, 200);
		return context.json(
			{ ...result, importedCount: result.organizationCount },
			text.startsWith("\ufeff") ? 201 : 200,
		);
	});
	return routes;
}
