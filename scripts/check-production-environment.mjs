import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	missingRequiredEnvironmentNames,
	paidSignUpSwitchName,
} from "./required-worker-environment.mjs";

const cloudflareApiBase = "https://api.cloudflare.com/client/v4";
const requiredCredentialVariables = [
	"CLOUDFLARE_API_TOKEN",
	"CLOUDFLARE_ACCOUNT_ID",
];

export function paidSignUpEnabledInProduction({ registeredNames = [], plainTextValues = {}, deployVariables }) {
	const values = deployVariables ?? plainTextValues;
	if (Object.hasOwn(values, paidSignUpSwitchName)) {
		const value = values[paidSignUpSwitchName] ?? "";
		if (value === "true" || value === "1") return true;
		if (value === "" || value === "false" || value === "0") return false;
		throw new Error(`${paidSignUpSwitchName} must be "true", "1", "false", "0" or empty`);
	}
	return deployVariables === undefined && registeredNames.includes(paidSignUpSwitchName);
}

export function mailSenderOverrideNames({ registeredNames = [], plainTextValues = {} }) {
	return ["MAIL_SENDER"].filter((name) => registeredNames.includes(name) || Object.hasOwn(plainTextValues, name));
}

export function deployVariablesOf(wranglerToml) {
	const match = /^\[vars\]\n([\s\S]*?)(?=^\[|$)/m.exec(wranglerToml);
	if (!match) return {};
	const values = {};
	for (const line of match[1].split("\n")) {
		const item = /^([A-Z0-9_]+)\s*=\s*"((?:\\.|[^"\\])*)"\s*$/.exec(line);
		if (item) values[item[1]] = item[2].replaceAll('\\"', '"').replaceAll('\\\\', '\\').replaceAll('\\n', '\n').replaceAll('\\r', '\r');
	}
	return values;
}

export function customDomainOf(wranglerToml) {
	const match = /^routes\s*=\s*\[\s*\{\s*pattern\s*=\s*"([^"]+)"\s*,\s*custom_domain\s*=\s*true\s*\}\s*\]/m.exec(wranglerToml);
	return match?.[1] ?? null;
}

export function productionEnvironmentFindings({ secretNames = [], registeredNames = [], plainTextValues = {}, deployVariables, customDomain = null }) {
	const modern = deployVariables !== undefined;
	let paidSignUpEnabled = false;
	let switchInvalid = false;
	try { paidSignUpEnabled = paidSignUpEnabledInProduction({ registeredNames, plainTextValues, deployVariables }); } catch (error) { if (!modern) throw error; switchInvalid = true; }
	const requiredDeploy = ["APP_BASE_URL", "SES_REGION", "MAIL_FROM_ADDRESS", "PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN", "PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN", "PAID_PLAN_INCLUDED_MEETING_MINUTES", "PAID_PLAN_STRIPE_PRICE_ID", "PAID_PLAN_STRIPE_TAX_RATE_ID", "VOICE_COST_LIMIT_USD"];
	const requiredSecrets = ["SECRET_ENCRYPTION_KEY", "BOT_API_TOKEN", "BOT_PROFILE_ENCRYPTION_KEY", "OPENAI_API_KEY", ...(paidSignUpEnabled ? ["CODE_HASH_KEY", "SES_ACCESS_KEY_ID", "SES_SECRET_ACCESS_KEY", "OPERATOR_EMAIL", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"] : [])];
	const source = modern ? deployVariables : plainTextValues;
	let missing = modern ? requiredDeploy.filter((name) => !deployVariables[name]) : missingRequiredEnvironmentNames({ registeredNames: registeredNames.filter((name) => plainTextValues[name] !== ""), paidSignUpEnabled });
	if (modern && Object.keys(deployVariables).length === 0 && Object.keys(plainTextValues).length > 0) missing = Object.keys(plainTextValues).filter((name) => name !== "FACILITATOR_URL");
	if (!modern && secretNames.length === 0 && registeredNames.length === 0 && Object.keys(plainTextValues).length === 0) missing = [];
	if (modern) missing.push(...requiredSecrets.filter((name) => !secretNames.includes(name)));
	const conflicting = modern ? ["APP_BASE_URL", "SES_REGION", "MAIL_FROM_ADDRESS", "PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN", "PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN", "PAID_PLAN_INCLUDED_MEETING_MINUTES", "PAID_PLAN_STRIPE_PRICE_ID", "PAID_PLAN_STRIPE_TAX_RATE_ID", "VOICE_COST_LIMIT_USD", "PAID_SIGN_UP_ENABLED", "FACILITATOR_URL"].filter((name) => secretNames.includes(name)) : [];
	const invalid = [];
	if (switchInvalid) invalid.push("PAID_SIGN_UP_ENABLED");
	if (modern) {
		for (const name of ["PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN", "PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN", "PAID_PLAN_INCLUDED_MEETING_MINUTES"]) if (!/^\d+$/.test(source[name] ?? "") || Number(source[name]) <= 0) invalid.push(name);
		if (/^\d+$/.test(source.PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN ?? "") && /^\d+$/.test(source.PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN ?? "") && Number(source.PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN) !== Math.floor(Number(source.PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN) * 11 / 10)) invalid.push("PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN");
		if (customDomain && source.APP_BASE_URL !== `https://${customDomain}`) invalid.push("APP_BASE_URL");
		if (!switchInvalid && source.PAID_SIGN_UP_ENABLED !== undefined && !["", "true", "1", "false", "0"].includes(source.PAID_SIGN_UP_ENABLED)) invalid.push("PAID_SIGN_UP_ENABLED");
	}
	return { paidSignUpEnabled, missing, conflicting, invalid, mailSenderOverride: mailSenderOverrideNames({ registeredNames, plainTextValues }) };
}

export const workerScriptNameOf = (wranglerToml) => {
	const topLevel = wranglerToml.split(/^\[/m)[0];
	const match = /^name\s*=\s*"([^"]+)"/m.exec(topLevel);
	if (!match) throw new Error("wrangler.toml has no top-level name");
	return match[1];
};

const workerNotDeployedCode = 10007;

const cloudflareGet = async (fetchFunction, token, path) => {
	const response = await fetchFunction(`${cloudflareApiBase}${path}`, {
		headers: { authorization: `Bearer ${token}` },
	});
	if (response.ok) return (await response.json()).result;
	if (response.status === 404) {
		const body = await response.json().catch(() => null);
		if (body?.errors?.some((error) => error.code === workerNotDeployedCode))
			return null;
	}
	throw new Error(
		`Cloudflare API ${path} failed with status ${response.status}`,
	);
};

export async function readProductionEnvironment({
	fetchFunction,
	token,
	accountId,
	scriptName,
}) {
	const base = `/accounts/${accountId}/workers/scripts/${scriptName}`;
	const secrets = await cloudflareGet(fetchFunction, token, `${base}/secrets`);
	const settings = await cloudflareGet(
		fetchFunction,
		token,
		`${base}/settings`,
	);
	const bindings = settings?.bindings ?? [];
	const plainTextValues = {};
	for (const binding of bindings)
		if (binding.type === "plain_text")
			plainTextValues[binding.name] = binding.text ?? "";
	const registeredNames = [
		...(secrets ?? []).map((secret) => secret.name),
		...bindings.map((binding) => binding.name),
	];
	return { secretNames: (secrets ?? []).map((secret) => secret.name), registeredNames, plainTextValues };
}

const main = async (argv, environment) => {
	const [wranglerTomlPath] = argv.slice(2);
	if (!wranglerTomlPath) {
		console.error(
			"Usage: node scripts/check-production-environment.mjs <wrangler.toml>",
		);
		return 2;
	}
	const missingCredentials = requiredCredentialVariables.filter(
		(name) => !environment[name],
	);
	if (missingCredentials.length > 0) {
		console.error(`Missing required values: ${missingCredentials.join(", ")}`);
		return 1;
	}
	const scriptName = workerScriptNameOf(readFileSync(wranglerTomlPath, "utf8"));
	const production = await readProductionEnvironment({
		fetchFunction: fetch,
		token: environment.CLOUDFLARE_API_TOKEN,
		accountId: environment.CLOUDFLARE_ACCOUNT_ID,
		scriptName,
	});
	const findings = productionEnvironmentFindings({ ...production, deployVariables: deployVariablesOf(readFileSync(wranglerTomlPath, "utf8")), customDomain: customDomainOf(readFileSync(wranglerTomlPath, "utf8")) });
	if (findings.mailSenderOverride.length > 0) {
		console.error(
			`Production Worker ${scriptName} must not set ${findings.mailSenderOverride.join(", ")}: the mail switch only serves end-to-end runs`,
		);
		return 1;
	}
	if (findings.missing.length || findings.conflicting.length || findings.invalid.length) {
		console.error(`Production Worker ${scriptName} configuration errors: missing=${findings.missing.join(",")}; conflicting=${findings.conflicting.join(",")}; invalid=${findings.invalid.join(",")}`);
		return 1;
	}
	console.log(
		`Production Worker ${scriptName} registers every required value (paid sign-up ${findings.paidSignUpEnabled ? "on" : "off"}).`,
	);
	return 0;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	process.exitCode = await main(process.argv, process.env);
}
