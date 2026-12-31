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

export function paidSignUpEnabledInProduction({
	registeredNames,
	plainTextValues,
}) {
	if (Object.hasOwn(plainTextValues, paidSignUpSwitchName)) {
		const value = plainTextValues[paidSignUpSwitchName];
		if (value === "true" || value === "1") return true;
		if (value === "" || value === "false" || value === "0") return false;
		throw new Error(
			`${paidSignUpSwitchName} must be "true", "1", "false", "0" or empty`,
		);
	}
	return registeredNames.includes(paidSignUpSwitchName);
}

export function mailSenderOverrideNames({ registeredNames, plainTextValues }) {
	return ["MAIL_SENDER"].filter(
		(name) =>
			registeredNames.includes(name) || Object.hasOwn(plainTextValues, name),
	);
}

export function productionEnvironmentFindings({
	registeredNames,
	plainTextValues,
}) {
	const paidSignUpEnabled = paidSignUpEnabledInProduction({
		registeredNames,
		plainTextValues,
	});
	const mailSenderOverride = mailSenderOverrideNames({
		registeredNames,
		plainTextValues,
	});
	return {
		paidSignUpEnabled,
		mailSenderOverride,
		missing: missingRequiredEnvironmentNames({
			registeredNames: registeredNames.filter(
				(name) => plainTextValues[name] !== "",
			),
			paidSignUpEnabled,
		}),
	};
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
	return { registeredNames, plainTextValues };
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
	const findings = productionEnvironmentFindings(production);
	if (findings.mailSenderOverride.length > 0) {
		console.error(
			`Production Worker ${scriptName} must not set ${findings.mailSenderOverride.join(", ")}: the mail switch only serves end-to-end runs`,
		);
		return 1;
	}
	if (findings.missing.length > 0) {
		console.error(
			`Production Worker ${scriptName} is missing these values: ${findings.missing.join(", ")}`,
		);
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
