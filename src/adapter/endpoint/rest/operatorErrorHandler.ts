import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import { OperatorErrorNotify } from "../../../domain/usecase/OperatorErrorNotify";

type OperatorErrorDeps = Parameters<typeof OperatorErrorNotify>[0];

export function createOperatorErrorHandler(deps: {
	clock: Clock;
	operator: OperatorErrorDeps | null;
}) {
	return async (error: Error, context: Context) => {
		if (error instanceof HTTPException) return error.getResponse();
		const method = context.req.method;
		const routePath = context.req.path;
		console.error(`unexpected error: ${method} ${routePath} ${error.name}`);
		if (deps.operator !== null)
			try {
				await OperatorErrorNotify(deps.operator, {
					method,
					routePath,
					error,
					occurredAtIso: deps.clock.nowIso(),
				});
			} catch (notifyError) {
				console.error(
					`operator notification failed: ${notifyError instanceof Error ? notifyError.name : "NonError"}`,
				);
			}
		return context.json({ error: { code: "internalError" } }, 500);
	};
}
