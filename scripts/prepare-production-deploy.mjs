import { readFileSync, writeFileSync } from "node:fs";

const databaseIdVariable = "CLOUDFLARE_D1_DATABASE_ID";
const requiredVariables = [
	databaseIdVariable,
	"CLOUDFLARE_API_TOKEN",
	"CLOUDFLARE_ACCOUNT_ID",
];
const placeholder = "REPLACE_WITH_D1_ID_AT_DEPLOY";

const [wranglerTomlPath] = process.argv.slice(2);
if (!wranglerTomlPath) {
	console.error(
		"Usage: node scripts/prepare-production-deploy.mjs <wrangler.toml>",
	);
	process.exit(2);
}

const missing = requiredVariables.filter((name) => !process.env[name]);
if (missing.length > 0) {
	console.error(`Missing required values: ${missing.join(", ")}`);
	process.exit(1);
}

const configuration = readFileSync(wranglerTomlPath, "utf8");
if (!configuration.includes(placeholder)) {
	console.error(`${wranglerTomlPath} does not contain ${placeholder}`);
	process.exit(1);
}
writeFileSync(
	wranglerTomlPath,
	configuration.replace(placeholder, () => process.env[databaseIdVariable]),
);
