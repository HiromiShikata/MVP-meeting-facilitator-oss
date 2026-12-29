import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, it } from "vitest";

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
