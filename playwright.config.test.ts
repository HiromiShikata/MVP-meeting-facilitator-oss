import { describe, expect, it } from "vitest";
import playwrightConfig from "./playwright.config";

const requiredEnvironmentKeys = [
	"SECRET_ENCRYPTION_KEY",
	"CODE_HASH_KEY",
	"SES_REGION",
	"SES_ACCESS_KEY_ID",
	"SES_SECRET_ACCESS_KEY",
	"MAIL_FROM_ADDRESS",
	"OPERATOR_EMAIL",
] as const;

describe("Playwright web server environment", () => {
	it("passes every paid-plan environment value to the started server", () => {
		const webServer = Array.isArray(playwrightConfig.webServer)
			? playwrightConfig.webServer[0]
			: playwrightConfig.webServer;

		expect(webServer).toBeDefined();
		const environment = webServer?.env ?? {};

		for (const key of requiredEnvironmentKeys) {
			const value = environment[key];
			expect(typeof value).toBe("string");
			if (typeof value === "string") expect(value.length).toBeGreaterThan(0);
		}
	});
});
