import { Alert, SectionCard, LoadingStatus } from "../../../../components/ui";

export type TwoFactorLoadStatusProps = {
	status: "loading" | "failed" | "forbidden";
};

const messages = {
	failed: "二要素認証の状態を読み込めませんでした",
	forbidden: "二要素認証の設定を変更する権限がありません",
} as const;

export default function TwoFactorLoadStatus({
	status,
}: TwoFactorLoadStatusProps) {
	if (status === "loading") return <LoadingStatus />;
	return (
		<SectionCard title="認証アプリ（TOTP）">
			<Alert>{messages[status]}</Alert>
		</SectionCard>
	);
}
