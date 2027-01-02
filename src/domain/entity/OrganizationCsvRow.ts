export type OrganizationCsvRow = { name: string; parentName: string | null };
export type CsvError = { line: number; message: string };
export type OrganizationCsvResult =
	{ ok: true; rows: OrganizationCsvRow[] } | { ok: false; errors: CsvError[] };

const HEADER = "組織名,親の組織名";

export function parseOrganizationCsv(
	text: string,
	existingOrganizationNames: ReadonlySet<string> = new Set(),
): OrganizationCsvResult {
	const lines = text
		.replace(/^\uFEFF/, "")
		.split(/\r?\n/)
		.filter((line, index, all) => line.length > 0 || index < all.length - 1);
	if (lines[0] !== HEADER)
		return {
			ok: false,
			errors: [{ line: 1, message: "CSV header must be 組織名,親の組織名" }],
		};
	const rows: OrganizationCsvRow[] = [];
	const errors: CsvError[] = [];
	const names = new Set<string>();
	for (let index = 1; index < lines.length; index += 1) {
		const lineNumber = index + 1;
		const columns = lines[index]
			.split(",")
			.map((column) => column.trim().replace(/^"|"$/g, ""));
		if (columns.length !== 2) {
			errors.push({
				line: lineNumber,
				message: "CSV row must contain two columns",
			});
			continue;
		}
		const name = columns[0].trim();
		const parentName = columns[1].trim() || null;
		if (!name) {
			errors.push({
				line: lineNumber,
				message: "Organization name is required",
			});
			continue;
		}
		if (names.has(name)) {
			errors.push({
				line: lineNumber,
				message: "Organization name is duplicated",
			});
			continue;
		}
		names.add(name);
		rows.push({ name, parentName });
	}
	for (const [index, row] of rows.entries()) {
		if (
			row.parentName &&
			!names.has(row.parentName) &&
			!existingOrganizationNames.has(row.parentName)
		)
			errors.push({
				line: index + 2,
				message: "Parent organization is not defined",
			});
	}
	const rowByName = new Map(rows.map((row) => [row.name, row]));
	for (const row of rows) {
		const seen = new Set<string>();
		let current: OrganizationCsvRow | undefined = row;
		while (current?.parentName) {
			if (seen.has(current.name)) {
				errors.push({
					line: rows.findIndex((candidate) => candidate.name === row.name) + 2,
					message: "Organization parent cycle detected",
				});
				break;
			}
			seen.add(current.name);
			current = rowByName.get(current.parentName);
		}
	}
	return errors.length ? { ok: false, errors } : { ok: true, rows };
}
