import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);

async function createFixture(
	mode: "restore-failure" | "success" | "signal",
	status = 0,
) {
	const root = await mkdtemp(join(tmpdir(), "meeting-entrypoint-"));
	const source = await readFile(
		join(process.cwd(), "container/meeting-entrypoint.sh"),
		"utf8",
	);
	await writeFile(join(root, "meeting-entrypoint.sh"), source);
	await chmod(join(root, "meeting-entrypoint.sh"), 0o755);
	await writeFile(join(root, "with-audio.sh"), '#!/bin/sh\nexec "$@"\n');
	await chmod(join(root, "with-audio.sh"), 0o755);
	const restore =
		mode === "restore-failure" ? "exit 1" : 'mkdir -p "$4"; exit 0';
	const run =
		mode === "signal"
			? `trap 'echo term > "$RUNNER_TERM"; exit 99' TERM
sh -c 'trap "printf term > \\"$BOT_STATE_DIR/bot-term\\"; printf term > \\"$BOT_TERM_EVIDENCE\\"; exit 0" TERM; : > "$BOT_STATE_DIR/bot-start"; while :; do sleep 0.02 & wait $!; done' &
bot=$!
while [ ! -e "$BOT_STATE_DIR/bot-start" ]; do sleep 0.01; done
printf '%s' "$bot" > "$BOT_STATE_DIR/bot.pid"
: > "$PID_READY.tmp"; echo ready > "$PID_READY"
while [ ! -s "$BOT_STATE_DIR/bot-term" ]; do sleep 0.02; done`
			: "";
	await writeFile(
		join(root, "node"),
		`#!/bin/sh
case "$1" in
*/bot-profile.mjs) ${restore} ;;
esac
shift
key=null
if [ -n "\${BOT_PROFILE_ENCRYPTION_KEY+set}" ]; then key="\\"$BOT_PROFILE_ENCRYPTION_KEY\\""; fi
printf '{"args":["%s","%s"],"key":%s}' "$1" "$2" "$key" > "$EVIDENCE"
${run}
printf runner-finished > "$FINISHED"
exit ${status}
`,
	);
	await chmod(join(root, "node"), 0o755);
	return root;
}

const withFakeNode = (root: string, env: NodeJS.ProcessEnv) => ({
	...env,
	PATH: `${root}:${env.PATH}`,
});

async function start(root: string, env: NodeJS.ProcessEnv) {
	return spawn(join(root, "meeting-entrypoint.sh"), ["meeting-42"], {
		env: withFakeNode(root, env),
		stdio: "ignore",
	});
}

describe("meeting-entrypoint.sh", () => {
	it("does not run the runner when profile restore fails", async () => {
		const root = await createFixture("restore-failure");
		const evidence = join(root, "evidence");
		const failure = await run(
			join(root, "meeting-entrypoint.sh"),
			["meeting-42"],
			{
				env: {
					...process.env,
					PATH: `${root}:${process.env.PATH}`,
					BOT_PROFILE_DIR: join(root, "profile"),
					BOT_PROFILE_ENCRYPTION_KEY: "secret",
					EVIDENCE: evidence,
					FINISHED: join(root, "finished"),
				},
			},
		).catch((error: { code?: number }) => error);
		expect(failure.code).not.toBe(0);
		expect(await readFile(evidence).catch(() => null)).toBeNull();
	});

	it.each([0, 3])(
		"restores the profile, unsets the key, passes run arguments, and propagates status %s",
		async (status) => {
			const root = await createFixture("success", status);
			const evidence = join(root, "evidence");
			if (status === 0) {
				await run(join(root, "meeting-entrypoint.sh"), ["meeting-42"], {
					env: {
						...process.env,
						PATH: `${root}:${process.env.PATH}`,
						BOT_PROFILE_DIR: join(root, "profile"),
						BOT_PROFILE_ENCRYPTION_KEY: "secret",
						EVIDENCE: evidence,
						FINISHED: join(root, "finished"),
					},
				});
			} else {
				await expect(
					run(join(root, "meeting-entrypoint.sh"), ["meeting-42"], {
						env: {
							...process.env,
							PATH: `${root}:${process.env.PATH}`,
							BOT_PROFILE_DIR: join(root, "profile"),
							BOT_PROFILE_ENCRYPTION_KEY: "secret",
							EVIDENCE: evidence,
							FINISHED: join(root, "finished"),
						},
					}),
				).rejects.toMatchObject({ code: status });
			}
			expect(JSON.parse(await readFile(evidence, "utf8"))).toEqual({
				args: ["run", "meeting-42"],
				key: null,
			});
		},
	);

	it.each([3, 0])(
		"signals only the bot pid, keeps the runner alive, and propagates the runner status %s",
		async (status) => {
			const root = await createFixture("signal", status);
			const evidence = join(root, "evidence");
			const child = await start(root, {
				...process.env,
				BOT_PROFILE_DIR: join(root, "profile"),
				BOT_PROFILE_ENCRYPTION_KEY: "secret",
				EVIDENCE: evidence,
				FINISHED: join(root, "finished"),
				RUNNER_TERM: join(root, "runner-term"),
				BOT_TERM_EVIDENCE: join(root, "bot-term-evidence"),
				PID_READY: join(root, "pid-ready"),
			});
			const pidReady = join(root, "pid-ready");
			while (!(await readFile(pidReady).catch(() => null)))
				await new Promise((resolve) => setTimeout(resolve, 10));
			child.kill("SIGTERM");
			const result = await new Promise<number>((resolve) =>
				child.once("exit", (code) => resolve(code ?? -1)),
			);
			expect(result).toBe(status);
			expect(await readFile(join(root, "bot-term-evidence"), "utf8")).toBe(
				"term",
			);
			expect(await readFile(join(root, "finished"), "utf8")).toBe(
				"runner-finished",
			);
			expect(
				await readFile(join(root, "runner-term")).catch(() => null),
			).toBeNull();
			expect(JSON.parse(await readFile(evidence, "utf8"))).toEqual({
				args: ["run", "meeting-42"],
				key: null,
			});
		},
	);
});
