import { copyFile, readFile, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const variables = [
	"CLOUDFLARE_D1_DATABASE_ID",
	"CLOUDFLARE_API_TOKEN",
	"CLOUDFLARE_ACCOUNT_ID",
] as const;
const values = {
	CLOUDFLARE_D1_DATABASE_ID: "made-up-d1-database-id",
	CLOUDFLARE_API_TOKEN: "made-up-api-token",
	CLOUDFLARE_ACCOUNT_ID: "made-up-account-id",
};
const deployValues = {
	APP_BASE_URL: "https://facilitator.example.test",
	SES_REGION: "us-east-1",
	MAIL_FROM_ADDRESS: "mail@example.test",
	PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "1000",
	PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1100",
	PAID_PLAN_INCLUDED_MEETING_MINUTES: "60",
	PAID_PLAN_STRIPE_PRICE_ID: "price_test",
	PAID_PLAN_STRIPE_TAX_RATE_ID: "tax_test",
	VOICE_COST_LIMIT_USD: "10.5",
	PAID_SIGN_UP_ENABLED: "true",
	FACILITATOR_ENABLED: "true",
};

type CommandResult = {
	code: number;
	stdout: string;
	stderr: string;
};

const createTemporaryWranglerToml = async () => {
	const directory = await mkdtemp(
		join(tmpdir(), "facilitator-production-deploy-"),
	);
	const path = join(directory, "wrangler.toml");
	await copyFile("wrangler.toml", path);
	return path;
};

const runPreparation = async (
	pathArguments: string[],
	environmentVariables: Record<string, string>,
): Promise<CommandResult> => {
	const environment = { PATH: process.env.PATH ?? "", ...environmentVariables };
	try {
		const result = await execFileAsync(
			"node",
			["scripts/prepare-production-deploy.mjs", ...pathArguments],
			{ env: environment },
		);
		return { code: 0, stdout: result.stdout, stderr: result.stderr };
	} catch (error) {
		const commandError = error as {
			code: number;
			stdout?: string;
			stderr?: string;
		};
		return {
			code: commandError.code,
			stdout: commandError.stdout ?? "",
			stderr: commandError.stderr ?? "",
		};
	}
};

describe("prepare production deploy script", () => {
	it("writes only the D1 database ID and preserves every other byte", async () => {
		const path = await createTemporaryWranglerToml();
		const original = await readFile(path);
		const result = await runPreparation([path], values);
		const updated = await readFile(path);

		expect(result.code).toBe(0);
		expect(updated).toEqual(
			Buffer.from(
				original
					.toString()
					.replace(
						'database_id = "REPLACE_WITH_D1_ID_AT_DEPLOY"',
						`database_id = "${values.CLOUDFLARE_D1_DATABASE_ID}"`,
					),
			),
		);
		expect(result.stdout).not.toContain(values.CLOUDFLARE_D1_DATABASE_ID);
		expect(result.stderr).not.toContain(values.CLOUDFLARE_D1_DATABASE_ID);
		expect(result.stdout).not.toContain(values.CLOUDFLARE_API_TOKEN);
		expect(result.stderr).not.toContain(values.CLOUDFLARE_API_TOKEN);
		expect(updated.toString()).not.toContain(values.CLOUDFLARE_API_TOKEN);
		expect(result.stdout).not.toContain(values.CLOUDFLARE_ACCOUNT_ID);
		expect(result.stderr).not.toContain(values.CLOUDFLARE_ACCOUNT_ID);
		expect(updated.toString()).not.toContain(values.CLOUDFLARE_ACCOUNT_ID);
	});

	it("writes every non-empty deploy variable and the facilitator URL", async () => {
		const path = await createTemporaryWranglerToml();
		const result = await runPreparation([path], { ...values, ...deployValues });
		const updated = await readFile(path, "utf8");
		expect(result.code).toBe(0);
		for (const [name, value] of Object.entries(deployValues))
			expect(updated).toContain(`${name} = "${value}"`);
		expect(updated).toContain(
			`FACILITATOR_URL = "${deployValues.APP_BASE_URL}"`,
		);
	});

	it("does not fail when deploy variables are absent", async () => {
		const path = await createTemporaryWranglerToml();
		const result = await runPreparation([path], values);
		const updated = await readFile(path, "utf8");
		expect(result.code).toBe(0);
		expect(updated).not.toContain("FACILITATOR_ENABLED");
	});

	it("accepts only the enabled facilitator repository variable value", async () => {
		const cases = [
			{ name: "unset", environment: {}, expectedCode: 0 },
			{
				name: "empty",
				environment: { FACILITATOR_ENABLED: "" },
				expectedCode: 0,
			},
			{
				name: "true",
				environment: { FACILITATOR_ENABLED: "true" },
				expectedCode: 0,
			},
			{
				name: "false",
				environment: { FACILITATOR_ENABLED: "false" },
				expectedCode: 1,
			},
			{
				name: "uppercase TRUE",
				environment: { FACILITATOR_ENABLED: "TRUE" },
				expectedCode: 1,
			},
			{
				name: "one",
				environment: { FACILITATOR_ENABLED: "1" },
				expectedCode: 1,
			},
			{
				name: "leading space",
				environment: { FACILITATOR_ENABLED: " true" },
				expectedCode: 1,
			},
		] as const;

		for (const testCase of cases) {
			const path = await createTemporaryWranglerToml();
			const original = await readFile(path);
			const result = await runPreparation([path], {
				...values,
				...testCase.environment,
			});
			const updated = await readFile(path, "utf8");

			expect(result.code, testCase.name).toBe(testCase.expectedCode);
			if (testCase.name === "true")
				expect(updated).toContain('FACILITATOR_ENABLED = "true"');
			else if (testCase.expectedCode === 0)
				expect(updated).not.toContain("FACILITATOR_ENABLED =");
			if (testCase.expectedCode === 1) {
				expect(result.stderr).toContain("FACILITATOR_ENABLED");
				expect(await readFile(path)).toEqual(original);
			}
		}
	});

	it("escapes TOML deploy variable values", async () => {
		const path = await createTemporaryWranglerToml();
		const result = await runPreparation([path], {
			...values,
			...deployValues,
			MAIL_FROM_ADDRESS: 'a"b\\c@example.test',
		});
		expect(result.code).toBe(0);
		expect(await readFile(path, "utf8")).toContain(
			'MAIL_FROM_ADDRESS = "a\\"b\\\\c@example.test"',
		);
	});

	it("passes every deploy variable from repository variables in the workflow", async () => {
		const workflow = await readFile(".github/workflows/deploy.yml", "utf8");
		for (const name of Object.keys(deployValues))
			expect(workflow).toContain(`${name}: "\${{ vars.${name} }}"`);
	});

	it.each([
		{
			missing: ["CLOUDFLARE_D1_DATABASE_ID"],
			environment: {
				CLOUDFLARE_API_TOKEN: values.CLOUDFLARE_API_TOKEN,
				CLOUDFLARE_ACCOUNT_ID: values.CLOUDFLARE_ACCOUNT_ID,
			},
		},
		{
			missing: ["CLOUDFLARE_API_TOKEN"],
			environment: {
				CLOUDFLARE_D1_DATABASE_ID: values.CLOUDFLARE_D1_DATABASE_ID,
				CLOUDFLARE_ACCOUNT_ID: values.CLOUDFLARE_ACCOUNT_ID,
			},
		},
		{
			missing: ["CLOUDFLARE_ACCOUNT_ID"],
			environment: {
				CLOUDFLARE_D1_DATABASE_ID: values.CLOUDFLARE_D1_DATABASE_ID,
				CLOUDFLARE_API_TOKEN: values.CLOUDFLARE_API_TOKEN,
			},
		},
		{
			missing: ["CLOUDFLARE_D1_DATABASE_ID", "CLOUDFLARE_API_TOKEN"],
			environment: { CLOUDFLARE_ACCOUNT_ID: values.CLOUDFLARE_ACCOUNT_ID },
		},
		{
			missing: ["CLOUDFLARE_D1_DATABASE_ID", "CLOUDFLARE_ACCOUNT_ID"],
			environment: { CLOUDFLARE_API_TOKEN: values.CLOUDFLARE_API_TOKEN },
		},
		{
			missing: ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"],
			environment: {
				CLOUDFLARE_D1_DATABASE_ID: values.CLOUDFLARE_D1_DATABASE_ID,
			},
		},
		{ missing: [...variables], environment: {} },
	] as const)(
		"fails naming exactly the missing variables: $missing",
		async ({ missing, environment }) => {
			const path = await createTemporaryWranglerToml();
			const original = await readFile(path);
			const result = await runPreparation([path], environment);
			const stderrVariables = variables.filter((variable) =>
				result.stderr.includes(variable),
			);

			expect(result.code).toBe(1);
			expect(stderrVariables).toEqual(missing);
			expect(await readFile(path)).toEqual(original);
		},
	);

	it("fails when the placeholder is absent and preserves the file", async () => {
		const path = await createTemporaryWranglerToml();
		const original = await readFile(path);
		const withoutPlaceholder = original
			.toString()
			.replace("REPLACE_WITH_D1_ID_AT_DEPLOY", "already-configured-id");
		await writeFile(path, withoutPlaceholder);
		const result = await runPreparation([path], values);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain("REPLACE_WITH_D1_ID_AT_DEPLOY");
		expect(await readFile(path, "utf8")).toBe(withoutPlaceholder);
	});

	it("fails with usage guidance when no path is provided", async () => {
		const result = await runPreparation([], values);

		expect(result.code).toBe(2);
		expect(result.stderr).toMatch(/usage/i);
	});
});
