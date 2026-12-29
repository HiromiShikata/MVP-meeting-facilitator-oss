export type PricingPlan = {
	id: string;
	monthlyAmountIncludingTaxYen: number;
	monthlyAmountExcludingTaxYen: number;
	taxAmountYen: number;
	includedMeetingMinutes: number;
};

export type PricingPlanResponse = { plan: PricingPlan };

export type PricingPlanReadState =
	| { status: "loading" }
	| { status: "ready"; plan: PricingPlan }
	| { status: "notOpen" }
	| { status: "forbidden" }
	| { status: "error"; httpStatus: number | null };
