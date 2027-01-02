import BackupCodesPanel from "./BackupCodesPanel";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: BackupCodesPanel,
	args: { backupCodes: ["ABCD-1234", "EFGH-5678", "IJKL-9012", "MNOP-3456"] },
};
export default meta;
export const Default = {};
