import {
	chmod,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { pbkdf2Sync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

describe("seed script", () => {
	it("quotes a tenant mail domain in seeded addresses", async () => {
		const directory = await mkdtemp(join(tmpdir(), "facilitator-seed-quote-"));
		const fakeNpx = join(directory, "npx");
		const output = join(directory, "commands");
		await writeFile(fakeNpx, `#!/bin/sh\nprintf '%s\\n' "$*" >> "${output}"\n`);
		await chmod(fakeNpx, 0o755);
		const env = {
			...process.env,
			PATH: `${directory}:${process.env.PATH}`,
			SEED_SUPERADMIN_EMAIL: "admin@example.com",
			SEED_SUPERADMIN_PASSWORD: "unchanged-password",
			SEED_TENANT_COMPANY_NAME: "架空商事株式会社",
			SEED_TENANT_SLUG: "kakuu",
			SEED_TENANT_MAIL_DOMAIN: "kakuu'example",
		};
		await execFileAsync("node", ["scripts/seed.mjs"], { env });
		const sql = await readFile(output, "utf8");
		expect(sql).toContain("sales@facilitator.kakuu''example");
		expect(sql).toContain("timekeeper@facilitator.kakuu''example");
		expect(sql).toContain("brainstorm@facilitator.kakuu''example");
	});

	it("keeps the sales facilitator as the only default and preserves edited settings on rerun", async () => {
		const directory = await mkdtemp(join(tmpdir(), "facilitator-seed-"));
		const fakeNpx = join(directory, "npx");
		const output = join(directory, "commands");
		await writeFile(fakeNpx, `#!/bin/sh\nprintf '%s\\n' "$*" >> "${output}"\n`);
		await chmod(fakeNpx, 0o755);
		const env = {
			...process.env,
			PATH: `${directory}:${process.env.PATH}`,
			SEED_SUPERADMIN_EMAIL: "admin@example.com",
			SEED_SUPERADMIN_PASSWORD: "unchanged-password",
			SEED_TENANT_COMPANY_NAME: "架空商事株式会社",
			SEED_TENANT_SLUG: "kakuu",
			SEED_TENANT_MAIL_DOMAIN: "kakuu.example",
		};
		await execFileAsync("node", ["scripts/seed.mjs"], { env });
		await execFileAsync("node", ["scripts/seed.mjs"], { env });
		const sql = await readFile(output, "utf8");
		expect(sql.match(/,'marin',1,/g)).toHaveLength(2);
		expect(sql).toContain("架空商事株式会社");
		expect(sql).toContain("'kakuu'");
		expect(sql).toContain("'kakuu.example'");
		expect(sql).toContain("担当者に渡す");
		expect(sql).not.toContain(
			"UPDATE users SET name='青山花子',password_hash=",
		);
		expect(sql).not.toContain("UPDATE meeting_facilitators SET");
	}, 20000);

	it.each([
		"SEED_TENANT_COMPANY_NAME",
		"SEED_TENANT_SLUG",
		"SEED_TENANT_MAIL_DOMAIN",
	])("fails naming missing %s", async (missingVariable) => {
		const directory = await mkdtemp(
			join(tmpdir(), "facilitator-seed-missing-"),
		);
		const fakeNpx = join(directory, "npx");
		await writeFile(fakeNpx, "#!/bin/sh\nexit 0\n");
		await chmod(fakeNpx, 0o755);
		const env = {
			...process.env,
			PATH: `${directory}:${process.env.PATH}`,
			SEED_SUPERADMIN_EMAIL: "admin@example.com",
			SEED_SUPERADMIN_PASSWORD: "unchanged-password",
			SEED_TENANT_COMPANY_NAME: "架空商事株式会社",
			SEED_TENANT_SLUG: "kakuu",
			SEED_TENANT_MAIL_DOMAIN: "kakuu.example",
		};
		delete env[missingVariable];
		await expect(
			execFileAsync("node", ["scripts/seed.mjs"], { env }),
		).rejects.toMatchObject({
			stderr: expect.stringContaining(missingVariable),
		});
	});
});

const seedEnvironment = {
	SEED_SUPERADMIN_EMAIL: "admin@example.com",
	SEED_SUPERADMIN_PASSWORD: "unchanged-password",
	SEED_TENANT_COMPANY_NAME: "架空商事株式会社",
	SEED_TENANT_SLUG: "kakuu",
	SEED_TENANT_MAIL_DOMAIN: "kakuu.example",
};

const runSeed = async (
	scriptArguments: string[] = [],
	extraEnvironment: Record<string, string> = {},
) => {
	const directory = await mkdtemp(join(tmpdir(), "facilitator-seed-run-"));
	const output = join(directory, "commands");
	const fakeNpx = join(directory, "npx");
	await writeFile(
		fakeNpx,
		`#!/usr/bin/env node\nrequire("node:fs").appendFileSync(${JSON.stringify(output)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`,
	);
	await chmod(fakeNpx, 0o755);
	const env: NodeJS.ProcessEnv = {
		...process.env,
		PATH: `${directory}:${process.env.PATH}`,
		...seedEnvironment,
	};
	delete env.E2E_PERSIST_DIR;
	Object.assign(env, extraEnvironment);
	let failure: unknown = null;
	try {
		await execFileAsync("node", ["scripts/seed.mjs", ...scriptArguments], {
			env,
		});
	} catch (error) {
		failure = error;
	}
	const recorded = await readFile(output, "utf8").catch(() => "");
	await rm(directory, { recursive: true, force: true });
	const commands: string[][] = recorded
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line));
	return { commands, failure };
};

const commandSql = (command: string[]) =>
	command[command.indexOf("--command") + 1];

const seedSql = async (scriptArguments: string[] = []) => {
	const { commands, failure } = await runSeed(scriptArguments);
	expect(failure).toBeNull();
	expect(commands).toHaveLength(1);
	return commandSql(commands[0]);
};

const createDatabase = async () => {
	const database = new DatabaseSync(":memory:");
	const migrations = (await readdir("migrations"))
		.filter((name) => name.endsWith(".sql"))
		.sort();
	for (const name of migrations)
		database.exec(await readFile(join("migrations", name), "utf8"));
	return database;
};

const seededTables = [
	"tenants",
	"organizations",
	"users",
	"user_organizations",
	"roles",
	"user_role_grants",
	"meeting_facilitators",
];

const snapshot = (database: DatabaseSync) =>
	Object.fromEntries(
		seededTables.map((table) => [
			table,
			database.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all(),
		]),
	);

const expectInitialRows = (database: DatabaseSync) => {
	const rows = (query: string) =>
		database
			.prepare(query)
			.all()
			.map((row) => ({ ...row }));
	expect(
		rows("SELECT company_name, slug, mail_domain, status FROM tenants"),
	).toEqual([
		{
			company_name: "架空商事株式会社",
			slug: "kakuu",
			mail_domain: "kakuu.example",
			status: "active",
		},
	]);
	expect(
		rows(
			"SELECT o.name, o.parent_id FROM organizations o JOIN tenants t ON t.id = o.tenant_id",
		),
	).toEqual([{ name: "架空商事株式会社", parent_id: null }]);
	expect(
		rows(
			"SELECT u.email, u.status, o.name AS organization, m.name AS membership FROM users u JOIN tenants t ON t.id = u.tenant_id JOIN organizations o ON o.id = u.organization_id JOIN user_organizations uo ON uo.user_id = u.id JOIN organizations m ON m.id = uo.organization_id",
		),
	).toEqual([
		{
			email: "admin@example.com",
			status: "active",
			organization: "架空商事株式会社",
			membership: "架空商事株式会社",
		},
	]);
	expect(
		rows(
			"SELECT r.name, r.fixed FROM user_role_grants g JOIN users u ON u.id = g.user_id JOIN roles r ON r.id = g.role_id ORDER BY r.name",
		),
	).toEqual([
		{ name: "Owner", fixed: "owner" },
		{ name: "SuperAdmin", fixed: "superAdmin" },
	]);
	expect(
		rows(
			"SELECT f.invite_email, f.is_default FROM meeting_facilitators f JOIN tenants t ON t.id = f.tenant_id ORDER BY f.invite_email",
		),
	).toEqual([
		{ invite_email: "brainstorm@facilitator.kakuu.example", is_default: 0 },
		{ invite_email: "sales@facilitator.kakuu.example", is_default: 1 },
		{ invite_email: "timekeeper@facilitator.kakuu.example", is_default: 0 },
	]);
};

describe("seed script target database", () => {
	it.each([
		{ name: "no persist directory", environment: {}, persist: [] },
		{
			name: "a persist directory",
			environment: { E2E_PERSIST_DIR: "/nonexistent/e2e-state" },
			persist: ["--persist-to", "/nonexistent/e2e-state"],
		},
	])(
		"writes only to the local database without arguments with $name",
		async ({ environment, persist }) => {
			const { commands, failure } = await runSeed([], environment);
			expect(failure).toBeNull();
			expect(commands).toEqual([
				[
					"wrangler",
					"d1",
					"execute",
					"facilitator-mvp",
					"--local",
					...persist,
					"--command",
					expect.any(String),
				],
			]);
		},
		20000,
	);

	it.each([
		{ name: "no persist directory", environment: {} },
		{
			name: "a persist directory",
			environment: { E2E_PERSIST_DIR: "/nonexistent/e2e-state" },
		},
	])(
		"writes to the remote database when production is named with $name",
		async ({ environment }) => {
			const { commands, failure } = await runSeed(
				["--production"],
				environment,
			);
			expect(failure).toBeNull();
			expect(commands).toEqual([
				[
					"wrangler",
					"d1",
					"execute",
					"facilitator-mvp",
					"--remote",
					"--command",
					expect.any(String),
				],
			]);
			const database = await createDatabase();
			database.exec(commandSql(commands[0]));
			expectInitialRows(database);
		},
		20000,
	);

	it.each(["--remote", "production", "--prod", "--production=false"])(
		"never reaches the remote database with the argument %s",
		async (argument) => {
			const { commands } = await runSeed([argument]);
			for (const command of commands) expect(command).not.toContain("--remote");
		},
		20000,
	);

	it("never reaches the remote database through environment variables alone", async () => {
		const { commands, failure } = await runSeed([], {
			NODE_ENV: "production",
			CLOUDFLARE_ENV: "production",
			SEED_PRODUCTION: "true",
			SEED_TARGET: "production",
			PRODUCTION: "1",
			npm_config_production: "true",
		});
		expect(failure).toBeNull();
		expect(commands).toHaveLength(1);
		expect(commands[0]).toContain("--local");
		expect(commands[0]).not.toContain("--remote");
	}, 20000);
});

describe("seed script database rows", () => {
	it("creates the tenant, organization, user, grants and facilitators on the first run", async () => {
		const database = await createDatabase();
		database.exec(await seedSql());
		expectInitialRows(database);
		const user = database.prepare("SELECT password_hash FROM users").get() as {
			password_hash: string;
		};
		const [algorithm, iterations, salt, hash] = user.password_hash.split("$");
		expect(algorithm).toBe("pbkdf2_sha256");
		expect(
			pbkdf2Sync(
				seedEnvironment.SEED_SUPERADMIN_PASSWORD,
				Buffer.from(salt, "base64"),
				Number(iterations),
				32,
				"sha256",
			).toString("base64"),
		).toBe(hash);
	}, 20000);

	it("adds no rows and keeps the password hash on the second run", async () => {
		const database = await createDatabase();
		database.exec(await seedSql());
		const first = snapshot(database);
		database.exec(await seedSql());
		expect(snapshot(database)).toEqual(first);
	}, 20000);

	it("keeps every value edited after the first run on the second run", async () => {
		const database = await createDatabase();
		database.exec(await seedSql());
		database.exec(`
			UPDATE tenants SET company_name='架空物産株式会社', mail_domain='edited.kakuu.example', status='suspended', retention_days=30;
			UPDATE organizations SET name='営業部';
			INSERT INTO organizations (id, tenant_id, name, parent_id) SELECT 'development', id, '開発部', 'root' FROM tenants;
			UPDATE users SET name='架空太郎', status='suspended', password_hash='edited-hash', organization_id='development';
			UPDATE user_organizations SET organization_id='development';
			INSERT INTO user_organizations (user_id, organization_id) SELECT id, 'root' FROM users;
			UPDATE roles SET permissions_json='["viewMeetingRecords"]';
			UPDATE user_role_grants SET viewable_organization_ids_json='["development"]', include_children=0;
			UPDATE meeting_facilitators SET name='進行役', voice='cedar', lines_json='[]';
		`);
		const edited = snapshot(database);
		database.exec(await seedSql());
		expect(snapshot(database)).toEqual(edited);
	}, 20000);
});
