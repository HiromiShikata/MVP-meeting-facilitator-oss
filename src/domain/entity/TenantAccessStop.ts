export type TenantAccessStop = {
	kind: "paymentFailed" | "ended";
	deletionScheduledAtIso: string | null;
};
