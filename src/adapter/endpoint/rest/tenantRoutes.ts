import { Hono } from "hono";
import { errorResponse, readJson } from "./auth";
import type { FacilitatorDeps } from "./restTypes";
export function createTenantRoutes(
	deps: FacilitatorDeps,
	auth: ReturnType<typeof import("./auth").createAuth>,
) {
	const routes = new Hono();
	const get = async (context: Parameters<typeof auth.requireAuth>[0]) =>
		auth.requireAuth(context);
	const response = (tenant: {
		companyName: string;
		retentionDays: number | null;
	}) => ({
		companyName: tenant.companyName,
		retentionDays: tenant.retentionDays,
	});
	routes.get("/", async (context) => {
		const current = await get(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		return context.json(response(current.tenant));
	});
	routes.put("/", async (context) => {
		const current = await get(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageTenantSettings")))
			return errorResponse(context, "forbidden");
		const body = await readJson(context);
		const retentionDays =
			body.retentionDays === null ? null : Number(body.retentionDays);
		if (
			retentionDays !== null &&
			(!Number.isInteger(retentionDays) || retentionDays <= 0)
		)
			return errorResponse(context, "invalidRetentionDays", 422);
		current.tenant.companyName = String(
			body.companyName ?? current.tenant.companyName,
		);
		current.tenant.retentionDays = retentionDays;
		await deps.tenants.save(current.tenant);
		return context.json(response(current.tenant));
	});
	routes.post("/", async (context) => {
		const current = await get(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		return errorResponse(context, "forbidden");
	});
	return routes;
}
