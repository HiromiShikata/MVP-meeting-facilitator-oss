import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);

async function createFixture() {
	const root = await mkdtemp(join(tmpdir(), "container-entry-"));
	const source = await readFile(
		join(process.cwd(), "container/container-entry.sh"),
		"utf8",
	);
	await writeFile(join(root, "container-entry.sh"), source);
	await chmod(join(root, "container-entry.sh"), 0o755);
	await writeFile(
		join(root, "meeting-entrypoint.sh"),
		'#!/bin/sh\nprintf "%s" "$1" > "$ENTRY_EVIDENCE"\n',
	);
	await chmod(join(root, "meeting-entrypoint.sh"), 0o755);
	await writeFile(
		join(root, "dumb-init"),
		'#!/bin/sh\nprintf x >> "$INIT_COUNT"\nwhile [ $# -gt 0 ]; do case "$1" in --single-child) shift ;; --) shift; break ;; *) break ;; esac; done\nexec "$@"\n',
	);
	await chmod(join(root, "dumb-init"), 0o755);
	return root;
}

describe("container-entry.sh", () => {
	it("runs dumb-init once and passes the meeting ID as the first argument when the start command is appended after the image ENTRYPOINT", async () => {
		const root = await createFixture();
		const evidence = join(root, "entry-arg");
		const count = join(root, "init-count");
		await run(
			join(root, "container-entry.sh"),
			[
				"/usr/bin/dumb-init",
				"--single-child",
				"--",
				join(root, "meeting-entrypoint.sh"),
				"meeting-42",
			],
			{
				env: {
					...process.env,
					CONTAINER_INIT: join(root, "dumb-init"),
					ENTRY_EVIDENCE: evidence,
					INIT_COUNT: count,
				},
			},
		);
		expect(await readFile(evidence, "utf8")).toBe("meeting-42");
		expect(await readFile(count, "utf8")).toBe("x");
	});

	it("fails without starting anything when the start command carries no meeting-entrypoint.sh", async () => {
		const root = await createFixture();
		const count = join(root, "init-count");
		await expect(
			run(join(root, "container-entry.sh"), ["meeting-42"], {
				env: {
					...process.env,
					CONTAINER_INIT: join(root, "dumb-init"),
					INIT_COUNT: count,
				},
			}),
		).rejects.toThrow();
		await expect(readFile(count, "utf8")).rejects.toThrow();
	});
});
