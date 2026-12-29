import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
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
