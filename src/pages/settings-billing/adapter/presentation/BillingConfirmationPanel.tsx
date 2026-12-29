import { Badge, Button, Card, PageHeading } from "../../../../components/ui";
import "./BillingContractPanel.css";

export default function BillingConfirmationPanel({
	phase,
	busy = false,
	portalAvailable = false,
	onRecheck,
	onOpenPortal,
}: {
	phase: "polling" | "timed-out";
	busy?: boolean;
	portalAvailable?: boolean;
	onRecheck: () => void;
	onOpenPortal: () => void;
}) {
	return (
		<>
			<PageHeading title="契約と支払い" />
			{phase === "polling" ? (
				<Card>
					<Badge tone="neutral">確認中</Badge>
					<p>お支払いを確認しています</p>
				</Card>
			) : (
				<Card>
					<Badge tone="neutral">確認中</Badge>
					<p>確認に時間がかかっています</p>
					<div className="billing-actions">
						<Button variant="secondary" disabled={busy} onClick={onRecheck}>
							再確認
						</Button>
						{portalAvailable && (
							<Button
								variant="secondary"
								disabled={busy}
								onClick={onOpenPortal}
							>
								支払い方法・領収書
							</Button>
						)}
					</div>
				</Card>
			)}
		</>
	);
}
