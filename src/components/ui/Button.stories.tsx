import { Button } from "./index";

const meta = { component: Button };
export default meta;
export const Primary = { args: { children: "Stripe で支払う" } };
export const Secondary = {
	args: { children: "支払い方法・領収書", variant: "secondary" },
};
export const DangerOutline = {
	args: { children: "解約する", variant: "danger-outline" },
};
export const Disabled = { args: { children: "申込む", disabled: true } };
