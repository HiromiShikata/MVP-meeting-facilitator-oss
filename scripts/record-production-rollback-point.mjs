import { execFile } from "node:child_process";
import { appendFile } from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const rollbackTables = [
	"meeting_facilitators",
	"roles",
	"tenant_audit_logs",
	"users",
];

export const rowCountSql = (tables) =>
	tables
		.map(
			(table) =>
				`SELECT '${table}' AS table_name, COUNT(*) AS row_count FROM ${table}`,
		)
		.join(" UNION ALL ");

export const bookmarkOf = (timeTravelInfoText) => {
	const match = /bookmark\s*:\s*(\S+)/i.exec(timeTravelInfoText);
	if (!match) throw new Error("rollbackBookmarkMissing");
	return match[1];
};

const run = async (args) => {
	const { stdout } = await execFileAsync("npx", ["wrangler", ...args], {
		maxBuffer: 16 * 1024 * 1024,
	});
	return stdout;
};

const main = async () => {
	const database = process.argv[2];
	if (!database) throw new Error("databaseNameRequired");
	const bookmark = bookmarkOf(
		await run(["d1", "time-travel", "info", database]),
	);
	const countOutput = await run([
		"d1",
		"execute",
		database,
		"--remote",
		"--json",
		"--command",
		rowCountSql(rollbackTables),
	]);
	const counts = JSON.parse(countOutput)[0].results;
	const lines = [
		"## Production rollback point",
		`Bookmark: \`${bookmark}\``,
		"Row counts before the migrations:",
		...counts.map((row) => `- ${row.table_name}: ${row.row_count}`),
		"To undo: `npx wrangler d1 time-travel restore " +
			`${database} --bookmark=${bookmark}\``,
	];
	const text = `${lines.join("\n")}\n`;
	process.stdout.write(text);
	if (process.env.GITHUB_STEP_SUMMARY)
		await appendFile(process.env.GITHUB_STEP_SUMMARY, text);
};

if (import.meta.url === `file://${process.argv[1]}`) await main();
