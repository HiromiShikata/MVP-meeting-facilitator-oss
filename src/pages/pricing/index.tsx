import { PublicPageLayout } from "../../components/ui";
import PricingPlanCard from "./adapter/presentation/PricingPlanCard";
import PricingStatusCard from "./adapter/presentation/PricingStatusCard";
import { usePricingPlanRead } from "./adapter/repository/usePricingPlanRead";
import type { PricingPlanReadState } from "./domain/PricingPlan";
import { useDocumentTitle } from "../useDocumentTitle";
import { usePaidSignUpInvited } from "../../components/ui/paidSignUpFlag";

export type PricingPageProps = { productName: string };

export function PricingPage({ productName }: PricingPageProps) {
	useDocumentTitle("料金");
	const state = usePricingPlanRead();
	const invited = usePaidSignUpInvited();
	return (
		<PublicPageLayout productName={productName} width="narrow">
			{invited ? (
				<PricingStatusCard
					message="現在、新規のお申し込みを受け付けていません。"
					isError={false}
				/>
			) : (
				<PricingContent state={state} productName={productName} />
			)}
		</PublicPageLayout>
	);
}

function PricingContent({
	state,
	productName,
}: {
	state: PricingPlanReadState;
	productName: string;
}) {
	switch (state.status) {
		case "loading":
			return <PricingStatusCard message="" isError={false} isLoading />;
		case "ready":
			return <PricingPlanCard productName={productName} plan={state.plan} />;
		case "notOpen":
			return (
				<PricingStatusCard
					message="お申込みは受け付けていません"
					isError={false}
				/>
			);
		case "forbidden":
			return (
				<PricingStatusCard
					message="この画面を表示する権限がありません"
					isError
				/>
			);
		case "error":
			return (
				<PricingStatusCard
					message={
						state.httpStatus === null
							? "通信に失敗しました"
							: `料金を読み込めませんでした（HTTP ${state.httpStatus}）`
					}
					isError
				/>
			);
	}
}
