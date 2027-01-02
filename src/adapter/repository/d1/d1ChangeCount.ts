// Real D1 reports changes under meta.changes; the node:sqlite test adapter reports changes at the top level.
export const d1ChangeCount = (result: unknown): number => {
	if (typeof result !== "object" || result === null) return 0;
	const record = result as { changes?: unknown; meta?: { changes?: unknown } };
	const changes = record.meta?.changes ?? record.changes;
	return typeof changes === "number" ? changes : 0;
};
