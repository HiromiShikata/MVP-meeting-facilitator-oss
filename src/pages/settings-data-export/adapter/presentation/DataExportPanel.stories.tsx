import DataExportPanel from "./DataExportPanel";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: DataExportPanel,
};
export default meta;

const shared = {
	tenantName: "架空商事株式会社",
	nowIso: "2026-12-28T00:00:00Z",
	creating: false,
	onCreate: () => undefined,
};

const item = (
	id: string,
	status: "ready" | "failed",
	expiresAtIso: string,
) => ({
	id,
	status,
	requestedByUserId: "user-1",
	requestedAtIso: "2026-12-27T01:14:00Z",
	expiresAtIso,
});

const ready = item("export-ready", "ready", "2027-01-03T01:14:00Z");

export const Empty = { args: { ...shared, items: [] } };
export const Creating = { args: { ...shared, items: [], creating: true } };
export const History = {
	args: {
		...shared,
		retentionDeadlineIso: "2027-03-31T14:59:59.999Z",
		items: [
			ready,
			item("export-expired", "ready", "2026-12-27T00:00:00Z"),
			item("export-failed", "failed", "2027-01-03T01:14:00Z"),
		],
		fileLists: {
			"export-ready": {
				state: "loaded",
				files: [
					{
						index: 0,
						name: "定例会議_2026-12-21_録音.webm",
						sizeBytes: 48234496,
					},
					{ index: 1, name: "定例会議_2026-12-21_議事録.md", sizeBytes: 12480 },
				],
			},
		},
	},
};
export const FilesLoading = {
	args: {
		...shared,
		items: [ready],
		fileLists: { "export-ready": { state: "loading" } },
	},
};
export const FilesFailed = {
	args: {
		...shared,
		items: [ready],
		fileLists: {
			"export-ready": {
				state: "failed",
				message: "ダウンロード期限が切れています",
			},
		},
	},
};
