export type Tenant = {
	id: string;
	slug: string;
	companyName: string;
	mailDomain: string | null;
	retentionDays: number | null;
	status: "active" | "stopped";
	stoppedAtIso?: string | null;
};
