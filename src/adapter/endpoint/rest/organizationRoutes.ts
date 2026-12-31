import { Hono } from "hono";
import { OrganizationCsvImport } from "../../../domain/usecase/OrganizationCsvImport";
import { errorResponse } from "./auth";
import type { FacilitatorDeps } from "./restTypes";
export function createOrganizationRoutes(
	deps: FacilitatorDeps,
	auth: ReturnType<typeof import("./auth").createAuth>,
) {
	const routes = new Hono();
	routes.get("/", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (
			!(await auth.permitted(current, "manageOrganizations")) &&
			!(await auth.permitted(current, "inviteAndManageUsers"))
		)
			return errorResponse(context, "forbidden");
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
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
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		return new Response(
			[
				"組織名,親の組織名",
				...organizations.map(
					(organization) =>
						`${escapeCsvFormula(organization.name)},${escapeCsvFormula(organizations.find((parent) => parent.id === organization.parentId)?.name ?? "")}`,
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
