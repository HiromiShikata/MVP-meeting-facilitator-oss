import {
	access,
	chmod,
	mkdtemp,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);

describe("bot-browser", () => {
	const prepare = async () => {
		const root = await mkdtemp(join(tmpdir(), "bot-browser-success-"));
		const chrome = join(root, "google-chrome");
		const chromePid = join(root, "chrome-pid");
		const chromeArgs = join(root, "chrome-args");
		await writeFile(
			chrome,
			`#!/bin/sh\necho $$ > "${chromePid}"\nprintf '%s\\n' "$@" > "$CHROME_ARGS.tmp"\nmv "$CHROME_ARGS.tmp" "$CHROME_ARGS"\nexec sleep 60\n`,
		);
		await chmod(chrome, 0o755);
		const script = join(root, "bot-browser");
		await writeFile(
			script,
			await readFile(join(process.cwd(), "container/bot-browser"), "utf8"),
		);
		await chmod(script, 0o755);
		const name = `account-${process.pid}-${root.slice(-6)}`;
		const portFile = `/tmp/bot-browser-port-${name}`;
		const profileDir = join(root, "profile");
		const env = {
			...process.env,
			PATH: `${root}:${process.env.PATH}`,
			BOT_PROFILE_DIR: profileDir,
			CHROME_ARGS: chromeArgs,
		};
		const probes = join(root, "probes");
		const probeCode = join(root, "probe-code");
		const answerProbeFrom = async (attempt: number) => {
			await writeFile(
				join(root, "node"),
				`#!/bin/sh\nprintf '%s' "$2" > "${probeCode}"\necho "$3" >> "${probes}"\n[ "$(wc -l < "${probes}")" -ge ${attempt} ]\n`,
			);
			await chmod(join(root, "node"), 0o755);
		};
		const readProbes = async () =>
			(await readFile(probes, "utf8")).trim().split("\n");
		const stopChrome = async () => {
			const written = await readFile(chromePid, "utf8").catch(() => "0");
			const pid = Number(written.trim());
			if (pid) {
				try {
					process.kill(pid, "SIGTERM");
				} catch {}
			}
		};
		const readArgs = async () => {
			let written: string | null = null;
			while (written === null) {
				written = await readFile(chromeArgs, "utf8").catch(() => null);
				if (written === null)
					await new Promise((resolve) => setTimeout(resolve, 10));
			}
			return written.split("\n");
		};
		return {
			root,
			script,
			name,
			portFile,
			profileDir,
			env,
			stopChrome,
			readArgs,
			probeCode,
			answerProbeFrom,
			readProbes,
		};
	};

	const withStartedChrome = async (
		attempt: number,
		check: (
			fixture: Awaited<ReturnType<typeof prepare>>,
			port: string,
		) => Promise<void>,
	) => {
		const fixture = await prepare();
		await fixture.answerProbeFrom(attempt);
		try {
			await run(fixture.script, ["--profile-name", fixture.name], {
				env: fixture.env,
			});
			await check(fixture, (await readFile(fixture.portFile, "utf8")).trim());
		} finally {
			await fixture.stopChrome();
			await rm(fixture.portFile, { force: true });
		}
	};

	it("starts Chrome, exposes the CDP port file, and passes the profile options", async () => {
		await withStartedChrome(1, async (fixture, port) => {
			expect(Number(port)).toBeGreaterThan(0);
			const args = await fixture.readArgs();
			expect(args).toContain(`--user-data-dir=${fixture.profileDir}`);
			expect(args).toContain(`--remote-debugging-port=${port}`);
			expect(args).toContain("--password-store=basic");
			expect(args).toContain("--no-first-run");
		});
	});

	it("retries until the CDP endpoint answers", async () => {
		await withStartedChrome(2, async (fixture, port) => {
			const url = `http://127.0.0.1:${port}/json/version`;
			expect(await fixture.readProbes()).toEqual([url, url]);
		});
	});

	it.each([
		{ name: "accepts a successful answer", status: 200, exits: [] },
		{ name: "rejects an unsuccessful answer", status: 503, exits: [1] },
	])("probe $name from the CDP endpoint", async ({ status, exits }) => {
		await withStartedChrome(1, async (fixture) => {
			const endpoint = createServer((_request, response) => {
				response.statusCode = status;
				response.end();
			});
			await new Promise<void>((resolve) =>
				endpoint.listen(0, "127.0.0.1", resolve),
			);
			const { port } = endpoint.address() as AddressInfo;
			const exited: number[] = [];
			const probe = new Function(
				"process",
				`return ${await readFile(fixture.probeCode, "utf8")}`,
			);
			try {
				await probe({
					argv: ["node", `http://127.0.0.1:${port}/json/version`],
					exit: (code: number) => exited.push(code),
				});
			} finally {
				endpoint.close();
			}
			expect(exited).toEqual(exits);
		});
	});

	it("reports failure when Chrome does not expose a CDP endpoint", async () => {
		const root = await mkdtemp(join(tmpdir(), "browser-agent-failure-"));
		const chrome = join(root, "google-chrome");
		await writeFile(chrome, "#!/bin/sh\nexit 1\n");
		await chmod(chrome, 0o755);
		const script = join(root, "bot-browser");
		await writeFile(
			script,
			await readFile(join(process.cwd(), "container/bot-browser"), "utf8"),
		);
		await chmod(script, 0o755);
		const name = `account-failure-${process.pid}`;
		const portFile = `/tmp/bot-browser-port-${name}`;
		await expect(
			run(script, ["--profile-name", name], {
				env: { ...process.env, PATH: `${root}:${process.env.PATH}` },
			}),
		).rejects.toThrow();
		await expect(access(portFile)).rejects.toThrow();
	});
});
