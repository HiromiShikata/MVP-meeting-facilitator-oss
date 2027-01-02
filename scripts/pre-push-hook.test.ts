import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const hook = resolve(process.cwd(), ".githooks/pre-push");
const zero = "0".repeat(40);
const local = "a".repeat(40);
const remote = "b".repeat(40);
let repository: string;

const push = (stdin: string, failing = "") => {
	const result = spawnSync("sh", [hook], {
		cwd: repository,
		input: stdin,
		env: {
			PATH: `${repository}:${process.env.PATH}`,
			CALLS: join(repository, "calls"),
			FAILING: failing,
		},
		encoding: "utf8",
	});
	const calls = readFileSync(join(repository, "calls"), "utf8")
		.split("\n")
		.filter(Boolean);
	return { status: result.status, calls };
};

beforeEach(() => {
	repository = mkdtempSync(join(tmpdir(), "pre-push-"));
	execFileSync("git", ["init", "--quiet", repository]);
	for (const tool of ["npm", "npx"]) {
		const path = join(repository, tool);
		writeFileSync(
			path,
			`#!/bin/sh\necho "${tool} $*" >> "$CALLS"\n[ "$FAILING" != "${tool} $*" ]\n`,
		);
		chmodSync(path, 0o755);
	}
});

afterEach(() => {
	rmSync(repository, { recursive: true, force: true });
});

const checks = ["npm run typecheck", "npm run lint"];

describe("pre-push hook", () => {
	it.each([
		{
			name: "tests from the remote commit of an existing branch",
			stdin: `refs/heads/a ${local} refs/heads/a ${remote}\n`,
			tests: [`npx vitest run --changed ${remote}`],
		},
		{
			name: "tests from origin/main for a new branch",
			stdin: `refs/heads/a ${local} refs/heads/a ${zero}\n`,
			tests: ["npx vitest run --changed origin/main"],
		},
		{
			name: "tests from origin/main without input",
			stdin: "",
			tests: ["npx vitest run --changed origin/main"],
		},
		{
			name: "runs no tests for a branch deletion",
			stdin: `(delete) ${zero} refs/heads/a ${remote}\n`,
			tests: [],
		},
	])("$name", ({ stdin, tests }) => {
		expect(push(stdin)).toEqual({ status: 0, calls: [...checks, ...tests] });
	});

	it.each([
		"npm run typecheck",
		"npm run lint",
		"npx vitest run --changed origin/main",
	])("rejects the push when %s fails", (failing) => {
		expect(push("", failing).status).not.toBe(0);
	});
});
