import { normalizeEmailAddress } from "./EmailAddress";
export type CsvError = { line: number; message: string };
export type UserCsvRow = {
	name: string;
	email: string;
	organizationName: string;
	roleName: string;
	viewableOrganizationNames: string[];
};
export type UserCsvResult =
	{ ok: true; rows: UserCsvRow[] } | { ok: false; errors: CsvError[] };
const HEADER = "氏名,メール,所属の組織名,ロール名,見られる組織名";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function parseUserCsv(text: string): UserCsvResult {
	const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
	if (lines[0] !== HEADER)
		return {
			ok: false,
			errors: [{ line: 1, message: "CSV header is invalid" }],
		};
	const rows: UserCsvRow[] = [];
	const errors: CsvError[] = [];
	const emails = new Map<string, string>();
	for (let index = 1; index < lines.length; index += 1) {
		if (!lines[index] && index === lines.length - 1) continue;
		const columns = lines[index]
			.split(",")
			.map((column) => column.trim().replace(/^"|"$/g, ""));
		const line = index + 1;
		if (columns.length !== 5) {
			errors.push({ line, message: "CSV row must contain five columns" });
			continue;
		}
		const [name, rawEmail, organizationName, roleName, viewable] = columns.map(
			(column) => column.trim(),
		);
		const email = normalizeEmailAddress(rawEmail ?? "");
		if (!name) errors.push({ line, message: "Name is required" });
		if (!email || !EMAIL.test(email))
			errors.push({ line, message: "A valid email is required" });
		if (!organizationName)
			errors.push({ line, message: "Organization is required" });
		if (!roleName) errors.push({ line, message: "Role is required" });
		const roleColumn = lines[index].split(",")[3]?.trim();
		if (/^"(?:superadmin|owner)"$/i.test(roleColumn ?? ""))
			errors.push({ line, message: "Protected roles cannot be imported" });
		if (emails.has(email) && emails.get(email) !== name)
			errors.push({ line, message: "Email is duplicated" });
		emails.set(email, name);
		if (name && EMAIL.test(email) && organizationName && roleName)
			rows.push({
				name,
				email,
				organizationName,
				roleName,
				viewableOrganizationNames: viewable
					? viewable
							.split(";")
							.map((value) => value.trim())
							.filter(Boolean)
					: [],
			});
	}
	return errors.length ? { ok: false, errors } : { ok: true, rows };
}
