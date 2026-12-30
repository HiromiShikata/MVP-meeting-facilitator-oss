import {
	chmod,
	copyFile,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

it("creates a SuperAdmin for the configured tenant slug", async () => {
	const directory = await mkdtemp(join(tmpdir(), "facilitator-superadmin-"));
	const fakeNpx = join(directory, "npx");
	const output = join(directory, "command");
	await writeFile(fakeNpx, `#!/bin/sh\nprintf '%s\\n' "$*" > "${output}"\n`);
	await chmod(fakeNpx, 0o755);

	await execFileAsync("node", ["scripts/create-superadmin.mjs"], {
		env: {
			...process.env,
			PATH: `${directory}:${process.env.PATH}`,
			SEED_TENANT_SLUG: "configured-tenant",
			SUPERADMIN_EMAIL: "admin@example.test",
			SUPERADMIN_PASSWORD: "local-password",
		},
	});

	const command = await readFile(output, "utf8");
	expect(command).toContain("WHERE slug='configured-tenant'");
});

const splitSqlStatements = (sql) => {
	const statements = [];
	let statement = "";
	let inString = false;
	for (let index = 0; index < sql.length; index += 1) {
		const character = sql[index];
		if (character === "'") {
			if (inString && sql[index + 1] === "'") {
				statement += sql[index] + sql[index + 1];
				index += 1;
				continue;
			}
			inString = !inString;
		}
		if (character === ";" && !inString) {
			statements.push(statement.trim());
			statement = "";
			continue;
		}
		statement += character;
	}
	if (statement.trim()) statements.push(statement.trim());
	return statements;
};

const migratedDatabaseTemplate = (async () => {
	const directory = await mkdtemp(
		join(tmpdir(), "facilitator-superadmin-template-"),
	);
	const databasePath = join(directory, "migrated.sqlite");
	const database = new DatabaseSync(databasePath);
	const migrationNames = (await readdir(join(process.cwd(), "migrations")))
		.filter((name) => name.endsWith(".sql"))
		.sort();
	for (const migrationName of migrationNames)
		database.exec(
			await readFile(join(process.cwd(), "migrations", migrationName), "utf8"),
		);
	database.close();
	return { directory, databasePath };
})();

beforeAll(async () => {
	await migratedDatabaseTemplate;
});

afterAll(async () => {
	const { directory } = await migratedDatabaseTemplate;
	await rm(directory, { recursive: true, force: true });
});

const initializeDatabase = async (databasePath: string, email?: string) => {
	await copyFile((await migratedDatabaseTemplate).databasePath, databasePath);
	const database = new DatabaseSync(databasePath);
	database.exec(
		"INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant-1', 'Example Tenant', 'configured-tenant', '2026-01-01T00:00:00.000Z'); INSERT INTO roles (id, tenant_id, name, fixed, permissions_json) VALUES ('super-admin', 'tenant-1', 'SuperAdmin', 'superAdmin', '[]');",
	);
	if (email)
		database.exec(
			`INSERT INTO users (id, tenant_id, name, email, password_hash, created_at) VALUES ('existing-user', 'tenant-1', 'Existing User', '${email}', 'existing-hash', '2026-01-01T00:00:00.000Z');`,
		);
	database.close();
};

const initializeExistingSuperAdminDatabase = async (
	databasePath: string,
	email: string,
) => {
	await initializeDatabase(databasePath, email);
	const database = new DatabaseSync(databasePath);
	database.exec(
		"INSERT INTO user_role_grants (user_id, tenant_id, role_id) VALUES ('existing-user', 'tenant-1', 'super-admin');",
	);
	database.close();
};

const writeFakeNpx = async (directory: string) => {
	const fakeNpx = join(directory, "npx");
	await writeFile(
		fakeNpx,
		`#!/usr/bin/env node
import { DatabaseSync } from "node:sqlite";

const commandIndex = process.argv.indexOf("--command");
const database = new DatabaseSync(process.env.TEST_DATABASE_PATH);
const results = [];
for (const statement of (${splitSqlStatements.toString()})(process.argv[commandIndex + 1])) {
\tconst trimmedStatement = statement.trim();
\tif (/^(SELECT|WITH|EXPLAIN|PRAGMA)\\b/i.test(trimmedStatement)) {
\t\tresults.push({ results: database.prepare(trimmedStatement).all() });
\t} else {
\t\tconst execution = database.prepare(trimmedStatement).run();
\t\tresults.push({ results: [], changes: Number(execution.changes) });
\t}
}
const remote = process.argv.includes("--remote");
const response = results.map((result) => ({
\tresults: result.results,
\tsuccess: true,
\tmeta: remote
\t\t? { duration: 0.1, changes: result.changes ?? 0, rows_read: 0, rows_written: result.changes ? 3 : 0 }
\t\t: { duration: 0.1 },
}));
database.close();
process.stdout.write(JSON.stringify(response));
`,
	);
	await chmod(fakeNpx, 0o755);
};

const runCreateSuperadmin = async (
	directory: string,
	databasePath: string,
	mode: "local" | "remote",
	email = "admin@example.test",
) =>
	execFileAsync(
		"node",
		[
			"scripts/create-superadmin.mjs",
			...(mode === "remote" ? ["--remote"] : []),
		],
		{
			env: {
				...process.env,
				PATH: `${directory}:${process.env.PATH}`,
				SEED_TENANT_SLUG: "configured-tenant",
				SUPERADMIN_EMAIL: email,
				SUPERADMIN_PASSWORD: "local-password",
				TEST_DATABASE_PATH: databasePath,
			},
		},
	);

const readUserAndGrantCounts = (databasePath: string, email: string) => {
	const database = new DatabaseSync(databasePath);
	const counts = database
		.prepare(
			"SELECT (SELECT COUNT(*) FROM users WHERE tenant_id='tenant-1' AND email=?) AS user_count, (SELECT COUNT(*) FROM user_role_grants WHERE tenant_id='tenant-1' AND user_id=(SELECT id FROM users WHERE tenant_id='tenant-1' AND email=? LIMIT 1) AND role_id='super-admin') AS grant_count",
		)
		.get(email, email);
	database.close();
	return counts;
};

it.each(["local", "remote"] as const)(
	"creates a SuperAdmin with the %s wrangler result shape",
	async (mode) => {
		const directory = await mkdtemp(join(tmpdir(), "facilitator-superadmin-"));
		const databasePath = join(directory, "database.sqlite");
		await initializeDatabase(databasePath);
		await writeFakeNpx(directory);

		try {
			await runCreateSuperadmin(directory, databasePath, mode);
			expect(
				readUserAndGrantCounts(databasePath, "admin@example.test"),
			).toEqual({
				user_count: 1,
				grant_count: 1,
			});
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	},
);

it.each(["local", "remote"] as const)(
	"succeeds for an existing SuperAdmin without duplicates with the %s wrangler result shape",
	async (mode) => {
		const directory = await mkdtemp(join(tmpdir(), "facilitator-superadmin-"));
		const databasePath = join(directory, "database.sqlite");
		await initializeExistingSuperAdminDatabase(
			databasePath,
			"admin@example.test",
		);
		await writeFakeNpx(directory);

		try {
			await runCreateSuperadmin(directory, databasePath, mode);
			expect(
				readUserAndGrantCounts(databasePath, "admin@example.test"),
			).toEqual({
				user_count: 1,
				grant_count: 1,
			});
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	},
);

it("fails when the configured tenant does not exist", async () => {
	const directory = await mkdtemp(join(tmpdir(), "facilitator-superadmin-"));
	const databasePath = join(directory, "database.sqlite");
	await initializeDatabase(databasePath);
	await writeFakeNpx(directory);

	try {
		await expect(
			execFileAsync("node", ["scripts/create-superadmin.mjs"], {
				env: {
					...process.env,
					PATH: `${directory}:${process.env.PATH}`,
					SEED_TENANT_SLUG: "missing-tenant",
					SUPERADMIN_EMAIL: "admin@example.test",
					SUPERADMIN_PASSWORD: "local-password",
					TEST_DATABASE_PATH: databasePath,
				},
			}),
		).rejects.toThrow();
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});

it("fails when the email has no SuperAdmin grant for the configured tenant", async () => {
	const directory = await mkdtemp(join(tmpdir(), "facilitator-superadmin-"));
	const databasePath = join(directory, "database.sqlite");
	await initializeDatabase(databasePath);
	const database = new DatabaseSync(databasePath);
	database.exec(
		"INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant-2', 'Other Tenant', 'other-tenant', '2026-01-01T00:00:00.000Z'); INSERT INTO users (id, tenant_id, name, email, password_hash, created_at) VALUES ('other-tenant-user', 'tenant-2', 'Other User', 'other@example.test', 'existing-hash', '2026-01-01T00:00:00.000Z');",
	);
	database.close();
	await writeFakeNpx(directory);

	try {
		await expect(
			runCreateSuperadmin(
				directory,
				databasePath,
				"local",
				"other@example.test",
			),
		).rejects.toThrow();
		expect(readUserAndGrantCounts(databasePath, "other@example.test")).toEqual({
			user_count: 0,
			grant_count: 0,
		});
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});
