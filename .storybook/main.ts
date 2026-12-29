import type { StorybookConfig } from "storybook";
const config: StorybookConfig = {
	stories: ["../src/**/*.stories.tsx"],
	addons: [],
	framework: { name: "@storybook/react-vite", options: {} },
};
export default config;
