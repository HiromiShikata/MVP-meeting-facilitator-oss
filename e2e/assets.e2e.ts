import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";

test("serves built static files and the app for every other path while open", async ({
	request,
}) => {
	const assets = readdirSync("dist/assets");
	expect(assets.length).toBeGreaterThan(0);
	for (const asset of assets) {
		const response = await request.get(`/assets/${asset}`);
		expect(response.status(), asset).toBe(200);
		expect(response.headers()["content-type"]).not.toContain("text/html");
		expect(await response.body()).toEqual(readFileSync(`dist/assets/${asset}`));
	}

	const index = readFileSync("dist/index.html", "utf8");
	for (const path of ["/", "/login", "/kakuu/meetings", "/assets/missing.js"]) {
		const response = await request.get(path);
		expect(response.status(), path).toBe(200);
		expect(await response.text()).toBe(index);
	}
});
