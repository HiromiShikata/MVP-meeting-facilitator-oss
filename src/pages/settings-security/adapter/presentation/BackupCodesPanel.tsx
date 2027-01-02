import { CopyValueButton } from "../../../../components/ui/CopyValueButton";
import { SectionCard } from "../../../../components/ui";
import "./security-panels.css";

export default function BackupCodesPanel({
	backupCodes,
}: {
	backupCodes: string[];
}) {
	return (
		<SectionCard title="予備のコード">
			<p>このコードは一度だけ表示されます</p>
			<ul className="backup-code-list">
				{backupCodes.map((backupCode) => (
					<li key={backupCode}>
						<code>{backupCode}</code>
					</li>
				))}
			</ul>
			<CopyValueButton value={backupCodes.join("\n")} label="予備のコード" />
		</SectionCard>
	);
}
