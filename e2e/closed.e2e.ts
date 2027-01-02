import { expect, test } from "@playwright/test";
import { readdirSync } from "node:fs";

test.use({ baseURL: process.env.E2E_CLOSED_BASE_URL });

const botHeaders = { authorization: "Bearer test-bot-token" };

test("shows only the preparing page and rejects the API while closed", async ({
	page,
	request,
}) => {
	for (const path of [
		"/",
		"/login",
		"/kakuu/meetings?q=&status=&organization=",
		"/index.html",
		"/assets/missing.js",
	]) {
		const response = await page.goto(path);
		expect(response?.status(), path).toBe(503);
		await expect(page).toHaveTitle("準備中です");
		await expect(page.getByRole("heading")).toHaveText("準備中です");
		await expect(page.locator("body")).toHaveText("準備中です");
		await expect(page.locator("input, button, form, a")).toHaveCount(0);
	}

	const assets = readdirSync("dist/assets");
	expect(assets.length).toBeGreaterThan(0);
	for (const asset of assets) {
		const response = await request.get(`/assets/${asset}`);
		expect(response.status(), asset).toBe(503);
		expect(response.headers()["content-type"]).toBe("text/html; charset=utf-8");
		expect(response.headers()["cache-control"]).toBe("no-store");
		expect(await response.text()).toContain("準備中です");
	}

	for (const response of [
		await request.get("/api/auth/session"),
		await request.post("/api/auth/login", {
			data: { email: "aoyama.hanako@platform.example", password: "unused" },
		}),
		await request.get("/api/bot/meetings/due", { headers: botHeaders }),
		await request.put("/api/bot/meetings/meeting-1/status", {
			headers: botHeaders,
			data: { status: "recording" },
		}),
	]) {
		expect(response.status(), response.url()).toBe(503);
		expect(await response.json()).toEqual({
			error: { code: "facilitatorDisabled" },
		});
	}
});
