import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { productionDeployActorFindings } from "./check-production-deploy-actor.mjs";

const execFileAsync = promisify(execFile);
const scriptPath = join(
	import.meta.dirname,
	"check-production-deploy-actor.mjs",
);
const owner = "made-up-owner";
const other = "made-up-other-user";

describe("productionDeployActorFindings", () => {
	it.each([
		{
			name: "allows a production run started and re-run by the owner",
			input: {
				target: "production",
				repositoryOwner: owner,
				actor: owner,
				triggeringActor: owner,
			},
			expectedFindings: 0,
		},
		{
			name: "compares logins case-insensitively",
			input: {
				target: "production",
				repositoryOwner: owner,
				actor: owner.toUpperCase(),
				triggeringActor: owner,
			},
			expectedFindings: 0,
		},
		{
			name: "refuses a production run whose actor is another user",
			input: {
				target: "production",
				repositoryOwner: owner,
				actor: other,
				triggeringActor: owner,
			},
			expectedFindings: 1,
		},
		{
			name: "refuses a re-run of the owner's run by another user",
			input: {
				target: "production",
				repositoryOwner: owner,
				actor: owner,
				triggeringActor: other,
			},
			expectedFindings: 1,
		},
		{
			name: "refuses when both actors are another user",
			input: {
				target: "production",
				repositoryOwner: owner,
				actor: other,
				triggeringActor: other,
			},
			expectedFindings: 2,
		},
		{
			name: "refuses a production run when the owner value is missing",
			input: {
				target: "production",
				repositoryOwner: "",
				actor: owner,
				triggeringActor: owner,
			},
			expectedFindings: 1,
		},
		{
			name: "refuses a production run when the actor value is missing",
			input: {
				target: "production",
				repositoryOwner: owner,
				actor: "",
				triggeringActor: owner,
			},
			expectedFindings: 1,
		},
		{
			name: "leaves the check target unchanged for any actor",
			input: {
				target: "check",
				repositoryOwner: owner,
				actor: other,
				triggeringActor: other,
			},
			expectedFindings: 0,
		},
	])("$name", ({ input, expectedFindings }) => {
		expect(productionDeployActorFindings(input)).toHaveLength(expectedFindings);
	});
});

describe("check-production-deploy-actor.mjs as a step", () => {
	it.each([
		{
			name: "exits 0 for an owner production run",
			env: {
				TARGET: "production",
				REPOSITORY_OWNER: owner,
				ACTOR: owner,
				TRIGGERING_ACTOR: owner,
			},
			expectedExitCode: 0,
		},
		{
			name: "exits 1 before any deploy step for another user's production run",
			env: {
				TARGET: "production",
				REPOSITORY_OWNER: owner,
				ACTOR: other,
				TRIGGERING_ACTOR: other,
			},
			expectedExitCode: 1,
		},
		{
			name: "exits 0 for a check run by another user",
			env: {
				TARGET: "check",
				REPOSITORY_OWNER: owner,
				ACTOR: other,
				TRIGGERING_ACTOR: other,
			},
			expectedExitCode: 0,
		},
	])("$name", async ({ env, expectedExitCode }) => {
		const result = await execFileAsync(process.execPath, [scriptPath], {
			env: { PATH: process.env.PATH ?? "", ...env },
		}).then(
			() => ({ code: 0, stderr: "" }),
			(error: { code: number; stderr: string }) => ({
				code: error.code,
				stderr: error.stderr,
			}),
		);
		expect(result.code).toBe(expectedExitCode);
		if (expectedExitCode === 1) expect(result.stderr).toContain("refused");
	});
});
