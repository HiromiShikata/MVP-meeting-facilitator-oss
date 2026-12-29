import type { Context } from "hono";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import { OperatorErrorNotify } from "../../../domain/usecase/OperatorErrorNotify";
import type { FacilitatorExtraDeps } from "./featureDeps";

export type ReportProviderFailure = (
	context: Context,
	error: Error,
) => Promise<void>;

export const providerFailure = (name: string) => {
	const error = new Error("identityProviderFailure");
	error.name = name;
	return error;
};

export const reportFailureTo = async (
	report: ReportProviderFailure | undefined,
	context: Context,
	name: string,
) => {
	if (!report) return;
	try {
		await report(context, providerFailure(name));
	} catch (notifyError) {
		console.error(notifyError);
	}
};

export const operatorProviderFailureReporter =
	(
		operatorErrors: FacilitatorExtraDeps["operatorErrors"],
		clock: Clock,
	): ReportProviderFailure =>
	(context, error) =>
		OperatorErrorNotify(operatorErrors, {
			method: context.req.method,
			routePath: context.req.path,
			error,
			occurredAtIso: clock.nowIso(),
		});
