import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
export default defineConfig({
	plugins: [react()],
	resolve: {
		alias: {
			"cloudflare:workers": resolve(
				__dirname,
				"src/testing/cloudflare-workers.ts",
			),
		},
	},
	test: {
		projects: [
			{
				extends: true,
				test: {
					name: "node",
					environment: "node",
					include: ["**/*.test.ts"],
					setupFiles: ["./vitest.setup.ts"],
				},
			},
			{
				extends: true,
				test: {
					name: "dom",
					environment: "jsdom",
					include: ["**/*.test.tsx"],
					setupFiles: ["./vitest.setup.ts", "./vitest.setup.dom.ts"],
				},
			},
		],
	},
	build: { outDir: "dist" },
});
