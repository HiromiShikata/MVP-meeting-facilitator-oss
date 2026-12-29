import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);

async function installRunBot(root: string) {
	const script = join(root, "run-bot.sh");
	await writeFile(
		script,
		await readFile(join(process.cwd(), "container/run-bot.sh"), "utf8"),
	);
	await chmod(script, 0o755);
	return script;
}

describe("run-bot.sh", () => {
	it("exits 143 without invoking node when the stop marker exists", async () => {
		const root = await mkdtemp(join(tmpdir(), "run-bot-stop-"));
		const bin = join(root, "bin");
		await mkdir(bin);
		const called = join(root, "node-called");
		await writeFile(
			join(bin, "node"),
			`#!/bin/sh\nprintf called > ${JSON.stringify(called)}\n`,
		);
		await chmod(join(bin, "node"), 0o755);
		const state = join(root, "state");
		await mkdir(state);
		await mkdir(join(state, "stop-requested"));
		const script = await installRunBot(root);
		await expect(
			run(script, ["run", "meeting"], {
				env: {
					...process.env,
					BOT_STATE_DIR: state,
					PATH: `${bin}:${process.env.PATH}`,
				},
			}),
		).rejects.toMatchObject({ code: 143 });
		expect(await readFile(called).catch(() => null)).toBeNull();
	});

	it("writes its pid and execs node with the adapter entry point and arguments", async () => {
		const root = await mkdtemp(join(tmpdir(), "run-bot-run-"));
		const bin = join(root, "bin");
		await mkdir(bin);
		const invocation = join(root, "invocation");
		await writeFile(
			join(bin, "node"),
			`#!/bin/sh\nprintf '%s\\n' "$@" > ${JSON.stringify(invocation)}\nprintf '%s' "$$" > ${JSON.stringify(join(root, "node-pid"))}\n`,
		);
		await chmod(join(bin, "node"), 0o755);
		const state = join(root, "state");
		await mkdir(state);
		const script = await installRunBot(root);
		await run(script, ["run", "meeting-42", "--mode", "test"], {
			env: {
				...process.env,
				BOT_STATE_DIR: state,
				PATH: `${bin}:${process.env.PATH}`,
			},
		});
		expect((await readFile(invocation, "utf8")).trim().split("\n")).toEqual([
			"/app/bin/adapter/entry-points/cli/index.js",
			"run",
			"meeting-42",
			"--mode",
			"test",
		]);
		expect((await readFile(join(state, "bot.pid"), "utf8")).trim()).toBe(
			(await readFile(join(root, "node-pid"), "utf8")).trim(),
		);
	});
});
