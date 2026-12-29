import { describe, expect, it } from "vitest";
import { parseExternalHttpsUrl } from "./ExternalHttpsUrl";

describe("parseExternalHttpsUrl", () => {
	it.each([
		{ value: "https://idp.example.com", ok: true },
		{ value: "https://login.example.co.jp/realms/main", ok: true },
		{ value: "http://idp.example.com", ok: false, reason: "notHttps" },
		{ value: "ftp://idp.example.com", ok: false, reason: "notHttps" },
		{ value: "not a url", ok: false, reason: "invalidUrl" },
		{
			value: "https://user:pass@idp.example.com",
			ok: false,
			reason: "credentialsInUrl",
		},
		{
			value: "https://idp.example.com:8443",
			ok: false,
			reason: "nonDefaultPort",
		},
		{ value: "https://127.0.0.1", ok: false, reason: "internalHost" },
		{ value: "https://10.0.0.5", ok: false, reason: "internalHost" },
		{ value: "https://169.254.169.254", ok: false, reason: "internalHost" },
		{ value: "https://0x7f000001", ok: false, reason: "internalHost" },
		{ value: "https://[::1]", ok: false, reason: "internalHost" },
		{ value: "https://localhost", ok: false, reason: "internalHost" },
		{ value: "https://intranet", ok: false, reason: "internalHost" },
		{ value: "https://sso.corp", ok: false, reason: "internalHost" },
		{ value: "https://db.internal", ok: false, reason: "internalHost" },
		{ value: "https://printer.local", ok: false, reason: "internalHost" },
	])("classifies $value", (row) => {
		const result = parseExternalHttpsUrl(row.value);
		expect(result.ok).toBe(row.ok);
		if (!result.ok && row.ok === false) expect(result.reason).toBe(row.reason);
	});
});
