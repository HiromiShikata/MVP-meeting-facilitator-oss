import { execFile } from "node:child_process";
import { appendFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const WRANGLER = fileURLToPath(
	new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url),
);

export const rollbackTables = [
	"meeting_facilitators",
	"roles",
	"tenant_audit_logs",
	"users",
];

export const existingTablesSql = (tables) =>
	`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${tables
		.map((table) => `'${table}'`)
		.join(", ")}) ORDER BY name`;

export const rowCountSql = (tables) =>
	tables
		.map(
			(table) =>
				`SELECT '${table}' AS table_name, COUNT(*) AS row_count FROM ${table}`,
		)
		.join(" UNION ALL ");

// Migration 0018 changes a mixed-case address only when no other address of the same tenant
// has the same lower-case form; the count below uses the same condition.
export const mixedCaseEmailSql = () =>
	"SELECT COUNT(*) AS mixed_case_total, COALESCE(SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM users AS other WHERE other.tenant_id = users.tenant_id AND other.id <> users.id AND lower(other.email) = lower(users.email)) THEN 1 ELSE 0 END), 0) AS migration_changes FROM users WHERE email <> lower(email)";

export const bookmarkOf = (timeTravelInfoJson) => {
	const bookmark = JSON.parse(timeTravelInfoJson).bookmark;
	if (typeof bookmark !== "string" || bookmark === "")
		throw new Error("rollbackBookmarkMissing");
	return bookmark;
};

export const summaryOf = ({ database, bookmark, existing, counts, mixed }) => {
	const lines = ["## Production rollback point", `Bookmark: \`${bookmark}\``];
	lines.push("Row counts before the migrations:");
	for (const table of rollbackTables) {
		const count = counts.find((row) => row.table_name === table);
		lines.push(
			`- ${table}: ${
				existing.includes(table) && count ? `${count.row_count} rows` : "absent"
			}`,
		);
	}
	lines.push(
		`- mixed-case e-mail addresses in users: ${
			existing.includes("users") && mixed
				? `${mixed.mixed_case_total} (migration 0018 changes ${mixed.migration_changes})`
				: "absent"
		}`,
	);
	lines.push(
		"To undo: `npx wrangler d1 time-travel restore " +
			`${database} --bookmark=${bookmark}\``,
	);
	return `${lines.join("\n")}\n`;
};

const wranglerJson = async (args) => {
	const { stdout } = await execFileAsync(
		process.execPath,
		[WRANGLER, ...args],
		{
			maxBuffer: 16 * 1024 * 1024,
		},
	);
	return stdout;
};

const remoteQuery = async (database, sql) =>
	JSON.parse(
		await wranglerJson([
			"d1",
			"execute",
			database,
			"--remote",
			"--json",
			"--command",
			sql,
		]),
	)[0].results;

const main = async () => {
	const database = process.argv[2];
	if (!database) throw new Error("databaseNameRequired");
	const bookmark = bookmarkOf(
		await wranglerJson(["d1", "time-travel", "info", database, "--json"]),
	);
	const existing = (
		await remoteQuery(database, existingTablesSql(rollbackTables))
	).map((row) => row.name);
	const present = rollbackTables.filter((table) => existing.includes(table));
	const counts =
		present.length === 0
			? []
			: await remoteQuery(database, rowCountSql(present));
	const mixed = existing.includes("users")
		? (await remoteQuery(database, mixedCaseEmailSql()))[0]
		: null;
	const text = summaryOf({ database, bookmark, existing, counts, mixed });
	process.stdout.write(text);
	if (process.env.GITHUB_STEP_SUMMARY)
		await appendFile(process.env.GITHUB_STEP_SUMMARY, text);
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
