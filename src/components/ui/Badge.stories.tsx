import { Badge } from "./index";

const meta = { component: Badge };
export default meta;
export const Neutral = { args: { children: "期間末に終了" } };
export const Success = { args: { children: "契約中", tone: "success" } };
export const Danger = { args: { children: "利用停止中", tone: "danger" } };
