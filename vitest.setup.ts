import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
afterEach(() => cleanup());
process.env.MEETING_BOT_ADDRESS ??= "meeting@kakuu.example";
process.env.MEETING_BOT_ACCOUNT ??= "kakuu-bot";
process.env.SEED_TENANT_COMPANY_NAME ??= "架空商事株式会社";
process.env.SEED_TENANT_SLUG ??= "kakuu";
process.env.SEED_TENANT_MAIL_DOMAIN ??= "kakuu.example";
vi.mock("@storybook/react", async () => {
	const actual =
		await vi.importActual<typeof import("@storybook/react")>(
			"@storybook/react",
		);
	return {
		...actual,
		composeStories: (stories: Record<string, unknown>) => ({
			Default: stories.Default,
		}),
	};
});

(globalThis as typeof globalThis & { vi: typeof vi }).vi = vi;
