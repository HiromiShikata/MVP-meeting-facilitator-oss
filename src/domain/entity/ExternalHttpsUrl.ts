export type ExternalHttpsUrlResult =
	| { ok: true; url: string }
	| {
			ok: false;
			reason:
				| "invalidUrl"
				| "notHttps"
				| "credentialsInUrl"
				| "nonDefaultPort"
				| "internalHost";
	  };

const INTERNAL_HOST_SUFFIXES = [
	".localhost",
	".local",
	".localdomain",
	".internal",
	".lan",
	".corp",
	".intranet",
	".home.arpa",
];

const isInternalHost = (host: string): boolean => {
	if (host === "" || host.startsWith("[")) return true;
	if (/^[0-9.]+$/.test(host) || /^0x[0-9a-f]+/i.test(host)) return true;
	if (!host.includes(".")) return true;
	return (
		host === "localhost" ||
		INTERNAL_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
	);
};

export const parseExternalHttpsUrl = (
	value: string,
): ExternalHttpsUrlResult => {
	let parsed: URL;
	try {
		parsed = new URL(value);
	} catch {
		return { ok: false, reason: "invalidUrl" };
	}
	if (parsed.protocol !== "https:") return { ok: false, reason: "notHttps" };
	if (parsed.username !== "" || parsed.password !== "")
		return { ok: false, reason: "credentialsInUrl" };
	if (parsed.port !== "") return { ok: false, reason: "nonDefaultPort" };
	if (isInternalHost(parsed.hostname))
		return { ok: false, reason: "internalHost" };
	return { ok: true, url: parsed.toString() };
};
