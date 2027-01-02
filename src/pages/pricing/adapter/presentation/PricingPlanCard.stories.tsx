import PricingPlanCard from "./PricingPlanCard";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: PricingPlanCard,
};
export default meta;
export const Default = {
	args: {
		productName: "Facilitator",
		plan: {
			id: "monthly",
			monthlyAmountIncludingTaxYen: 1100,
			monthlyAmountExcludingTaxYen: 1000,
			taxAmountYen: 100,
			includedMeetingMinutes: 1800,
		},
	},
};
