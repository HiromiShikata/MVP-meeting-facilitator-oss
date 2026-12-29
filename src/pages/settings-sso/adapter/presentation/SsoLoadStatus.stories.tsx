import SsoLoadStatus from "./SsoLoadStatus";

const meta = { component: SsoLoadStatus };
export default meta;
export const Loading = { args: { status: "loading" } };
export const LoadFailed = { args: { status: "failed" } };
export const Forbidden = { args: { status: "forbidden" } };
