export type ScheduledPart = {
	name: string;
	run: () => Promise<unknown>;
};

export async function ScheduledDailyWork(deps: {
	parts: ScheduledPart[];
	reportPartFailure: (partName: string, error: unknown) => Promise<void>;
	summary: () => Promise<unknown>;
}): Promise<void> {
	const failures: unknown[] = [];
	const failedNames: string[] = [];
	for (const part of deps.parts) {
		try {
			await part.run();
		} catch (error) {
			failures.push(error);
			failedNames.push(part.name);
			try {
				await deps.reportPartFailure(part.name, error);
			} catch (reportError) {
				failures.push(reportError);
			}
		}
	}
	try {
		await deps.summary();
	} catch (error) {
		failures.push(error);
		failedNames.push("summary");
	}
	if (failures.length === 1) throw failures[0];
	if (failures.length > 1)
		throw new AggregateError(
			failures,
			`scheduled daily work failed in: ${failedNames.join(", ")}`,
		);
}
