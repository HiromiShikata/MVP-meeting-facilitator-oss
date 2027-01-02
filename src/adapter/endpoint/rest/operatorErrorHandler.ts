import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { routePath } from "hono/route";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import { OperatorErrorNotify } from "../../../domain/usecase/OperatorErrorNotify";
import { SignInAuditRecordFailure } from "./signInAuditRecordFailure";

type OperatorErrorDeps = Parameters<typeof OperatorErrorNotify>[0];

export function createOperatorErrorHandler(deps: {
	clock: Clock;
	operator: OperatorErrorDeps | null;
}) {
	return async (error: Error, context: Context) => {
		if (error instanceof HTTPException) return error.getResponse();
		const auditFailure =
			error instanceof SignInAuditRecordFailure ? error : null;
		const reportedError =
			auditFailure?.cause instanceof Error ? auditFailure.cause : error;
		const method = context.req.method;
		const matchedRoutePath = routePath(context) || context.req.path;
		console.error(
			`unexpected error: ${method} ${matchedRoutePath} ${reportedError.name}`,
		);
		if (deps.operator !== null)
			try {
				await OperatorErrorNotify(deps.operator, {
					method,
					routePath: matchedRoutePath,
					status: 500,
					error: reportedError,
					occurredAtIso: deps.clock.nowIso(),
				});
			} catch (notifyError) {
				console.error(
					`operator notification failed: ${notifyError instanceof Error ? notifyError.name : "NonError"}`,
				);
			}
		if (auditFailure !== null) return auditFailure.getResponse();
		return context.json({ error: { code: "internalError" } }, 500);
	};
}
