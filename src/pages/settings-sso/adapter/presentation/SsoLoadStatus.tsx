import { Alert, Card, LoadingStatus } from "../../../../components/ui";

export type SsoLoadStatusProps = {
	status: "loading" | "failed" | "forbidden";
};

const messages = {
	failed: "SSO の設定を読み込めませんでした",
	forbidden: "SSO の設定を変更する権限がありません",
} as const;

export default function SsoLoadStatus({ status }: SsoLoadStatusProps) {
	if (status === "loading") return <LoadingStatus />;
	return (
		<Card>
			<Alert>{messages[status]}</Alert>
		</Card>
	);
}
