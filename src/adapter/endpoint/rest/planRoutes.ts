import { Hono } from "hono";
import {
	planMonthlyTaxAmountYen,
	type Plan,
} from "../../../domain/entity/Plan";

export type PlanRouteDeps = {
	plans: Plan[];
};

export function createPlanRoutes(deps: PlanRouteDeps) {
	const routes = new Hono();

	routes.get("/plan", (context) => {
		const plan = deps.plans[0];
		if (!plan) throw new Error("paidPlanNotConfigured");
		return context.json({
			plan: {
				id: plan.id,
				monthlyAmountIncludingTaxYen: plan.monthlyAmountIncludingTaxYen,
				monthlyAmountExcludingTaxYen: plan.monthlyAmountExcludingTaxYen,
				taxAmountYen: planMonthlyTaxAmountYen(plan),
				includedMeetingMinutes: plan.includedMeetingMinutes,
			},
		});
	});

	return routes;
}
