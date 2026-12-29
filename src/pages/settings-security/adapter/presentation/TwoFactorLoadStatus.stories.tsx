import TwoFactorLoadStatus from "./TwoFactorLoadStatus";

const meta = { component: TwoFactorLoadStatus };
export default meta;
export const Loading = { args: { status: "loading" } };
export const LoadFailed = { args: { status: "failed" } };
export const Forbidden = { args: { status: "forbidden" } };
