import { Hono } from "hono";
import type { InterviewCreate } from "../../../domain/usecase/InterviewCreate";
import { botTokenMatches, errorResponse, readJson } from "./auth";

export type InterviewRouteDeps = {
	enabled: boolean;
	serviceKey: string | null;
	create: InterviewCreate;
};

export function createInterviewRoutes(deps: InterviewRouteDeps) {
	const app = new Hono();

	app.post("/", async (context) => {
		if (!deps.enabled) return context.notFound();
		if (!botTokenMatches(deps.serviceKey, context.req.header("authorization")))
			return errorResponse(context, "invalidCredentials", 401);
		const body = await readJson(context);
		if (
			typeof body.bookingId !== "string" ||
			typeof body.applicantSlug !== "string" ||
			typeof body.startsAtIso !== "string"
		)
			return errorResponse(context, "invalidRequest", 400);
		const result = await deps.create.run({
			bookingId: body.bookingId,
			applicantSlug: body.applicantSlug,
			startsAtIso: body.startsAtIso,
		});
		if (!result.ok)
			return result.reason === "applicantNotFound"
				? errorResponse(context, "notFound", 404)
				: errorResponse(context, "invalidReference", 422);
		return context.json({
			interviewUrl: `${new URL(context.req.url).origin}/interview/${result.token}`,
		});
	});

	return app;
}
