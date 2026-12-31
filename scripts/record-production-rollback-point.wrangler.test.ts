import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const root = join(__dirname, "..");
const accountId = "acc-test";
const databaseUuid = "00000000-0000-4000-8000-000000000001";
const bookmark = "00000003-00000004-00004f2b-abcdef0123456789abcdef0123456789";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	while (cleanups.length > 0) await cleanups.pop()?.();
});

// A stand-in for the Cloudflare D1 API. It runs every query against a real SQLite
// file, so a missing table fails here exactly as it does on the real API.
const startStandIn = async (databaseFile: string) => {
	const database = new DatabaseSync(databaseFile);
	const server = createServer((request, response) => {
		let raw = "";
		request.on("data", (chunk) => {
			raw += chunk;
		});
		request.on("end", () => {
			const send = (status: number, result: unknown, message?: string) => {
				response.writeHead(status, { "content-type": "application/json" });
				response.end(
					JSON.stringify(
						status < 400
							? { success: true, errors: [], messages: [], result }
							: {
									success: false,
									errors: [{ code: 7500, message }],
									messages: [],
									result: null,
								},
					),
				);
			};
			const url = new URL(request.url ?? "/", "http://stand-in");
			const prefix = `/client/v4/accounts/${accountId}/d1/database/`;
			if (!url.pathname.startsWith(prefix)) return send(404, null, "not found");
			const tail = decodeURIComponent(url.pathname.slice(prefix.length));
			if (request.method === "GET" && tail === "facilitator-mvp")
				return send(200, { uuid: databaseUuid, name: "facilitator-mvp" });
			if (request.method === "GET" && tail === databaseUuid)
				return send(200, {
					uuid: databaseUuid,
					name: "facilitator-mvp",
					version: "beta",
				});
			if (
				request.method === "GET" &&
				tail === `${databaseUuid}/time_travel/bookmark`
			)
				return send(200, { bookmark });
			if (request.method === "POST" && tail === `${databaseUuid}/query`) {
				const { sql } = JSON.parse(raw) as { sql: string };
				try {
					const results = database.prepare(sql).all();
					return send(200, [{ results, success: true, meta: {} }]);
				} catch (error) {
					return send(400, null, (error as Error).message);
				}
			}
			return send(404, null, "not found");
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;
	cleanups.push(async () => {
		await new Promise<void>((resolve) => server.close(() => resolve()));
		database.close();
	});
	return `http://127.0.0.1:${port}/client/v4`;
};

const runScript = async (apiBaseUrl: string) => {
	const cwd = await mkdtemp(join(tmpdir(), "rollback-point-cwd-"));
	cleanups.push(() => rm(cwd, { recursive: true, force: true }));
	const { stdout } = await execFileAsync(
		process.execPath,
		[
			join(root, "scripts/record-production-rollback-point.mjs"),
			"facilitator-mvp",
		],
		{
			cwd,
			env: {
				...process.env,
				CLOUDFLARE_API_BASE_URL: apiBaseUrl,
				CLOUDFLARE_API_TOKEN: "test-token",
				CLOUDFLARE_ACCOUNT_ID: accountId,
				WRANGLER_SEND_METRICS: "false",
				GITHUB_STEP_SUMMARY: "",
			},
		},
	);
	return stdout;
};

const newDatabaseFile = async () => {
	const directory = await mkdtemp(join(tmpdir(), "rollback-point-"));
	cleanups.push(() => rm(directory, { recursive: true, force: true }));
	return join(directory, "d1.sqlite");
};

describe("record-production-rollback-point with the real wrangler", () => {
	it("records the bookmark and marks the tables absent on an empty database", async () => {
		const apiBaseUrl = await startStandIn(await newDatabaseFile());
		const output = await runScript(apiBaseUrl);
		expect(output).toContain(`Bookmark: \`${bookmark}\``);
		for (const table of [
			"meeting_facilitators",
			"roles",
			"tenant_audit_logs",
			"users",
		])
			expect(output).toContain(`- ${table}: absent`);
		expect(output).toContain("mixed-case e-mail addresses in users: absent");
	}, 60_000);

	it("counts the rows of the existing tables and the e-mail addresses migration 0018 changes", async () => {
		const file = await newDatabaseFile();
		const setup = new DatabaseSync(file);
		setup.exec(`
			CREATE TABLE users (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, email TEXT NOT NULL);
			INSERT INTO users VALUES ('u1','t1','A@example.com'), ('u2','t1','B@example.com'), ('u3','t1','b@example.com'), ('u4','t2','c@example.com');
			CREATE TABLE roles (id TEXT PRIMARY KEY);
			INSERT INTO roles VALUES ('r1'), ('r2');
		`);
		setup.close();
		const apiBaseUrl = await startStandIn(file);
		const output = await runScript(apiBaseUrl);
		expect(output).toContain("- users: 4 rows");
		expect(output).toContain("- roles: 2 rows");
		expect(output).toContain("- meeting_facilitators: absent");
		expect(output).toContain("- tenant_audit_logs: absent");
		// B and b collide in tenant t1, so migration 0018 leaves both; A is the only change.
		expect(output).toContain(
			"mixed-case e-mail addresses in users: 2 (migration 0018 changes 1)",
		);
	}, 60_000);
});
