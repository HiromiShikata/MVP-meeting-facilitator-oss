import { readFileSync, writeFileSync } from "node:fs";
import {
	requiredDeployVariableNames,
	optionalDeployVariableNames,
} from "./required-worker-environment.mjs";
const databaseIdVariable = "CLOUDFLARE_D1_DATABASE_ID";
const requiredVariables = [
	databaseIdVariable,
	"CLOUDFLARE_API_TOKEN",
	"CLOUDFLARE_ACCOUNT_ID",
];
const placeholder = "REPLACE_WITH_D1_ID_AT_DEPLOY";
const facilitatorEnabled = process.env.FACILITATOR_ENABLED;
const [wranglerTomlPath] = process.argv.slice(2);
if (!wranglerTomlPath) {
	console.error(
		"Usage: node scripts/prepare-production-deploy.mjs <wrangler.toml>",
	);
	process.exit(2);
}
if (facilitatorEnabled && facilitatorEnabled !== "true") {
	console.error('FACILITATOR_ENABLED must be empty or "true"');
	process.exit(1);
}
const missing = requiredVariables.filter((name) => !process.env[name]);
if (missing.length) {
	console.error(`Missing required values: ${missing.join(", ")}`);
	process.exit(1);
}
const configuration = readFileSync(wranglerTomlPath, "utf8");
if (!configuration.includes(placeholder)) {
	console.error(`${wranglerTomlPath} does not contain ${placeholder}`);
	process.exit(1);
}
const variables = [
	...requiredDeployVariableNames,
	...optionalDeployVariableNames,
]
	.map((name) => [name, process.env[name]])
	.filter((entry) => entry[1]);
const appBaseUrl = process.env.APP_BASE_URL;
if (appBaseUrl) variables.push(["FACILITATOR_URL", appBaseUrl]);
const tomlEscape = (value) =>
	`"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n").replaceAll("\r", "\\r")}"`;
const varsTable = variables.length
	? `\n[vars]\n${variables.map(([name, value]) => `${name} = ${tomlEscape(value)}`).join("\n")}\n`
	: "";
const withoutVars = configuration.replace(/^\n?\[vars\][\s\S]*$/m, "\n");
writeFileSync(
	wranglerTomlPath,
	withoutVars.replace(placeholder, () => process.env[databaseIdVariable]) +
		varsTable,
);
