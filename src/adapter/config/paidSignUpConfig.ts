import type { Plan } from "../../domain/entity/Plan";
import { paidSignUpRequiredEnvironmentNames } from "../../../scripts/required-worker-environment.mjs";

export type PaidSignUpEnvironment = Partial<
	Record<
		| "PAID_SIGN_UP_ENABLED"
		| "PAID_SIGN_UP_INVITED_EMAILS"
		| "APP_BASE_URL"
		| "STRIPE_SECRET_KEY"
		| "STRIPE_WEBHOOK_SECRET"
		| "PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN"
		| "PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN"
		| "PAID_PLAN_INCLUDED_MEETING_MINUTES"
		| "PAID_PLAN_STRIPE_PRICE_ID"
		| "PAID_PLAN_STRIPE_TAX_RATE_ID",
		string
	>
>;

export type PaidSignUpConfig = {
	appBaseUrl: string;
	stripeSecretKey: string;
	stripeWebhookSecret: string;
	plans: Plan[];
};

const PAID_PLAN_ID = "standard";

const wholeNumberOf = (name: string, value: string): number => {
	const number = Number(value);
	if (!Number.isInteger(number) || number <= 0)
		throw new Error(`${name} must be a positive whole number`);
	return number;
};

const readPaidPlan = (env: PaidSignUpEnvironment): Plan => {
	const excludingTaxYen = wholeNumberOf(
		"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
		env.PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN as string,
	);
	const includingTaxYen = wholeNumberOf(
		"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
		env.PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN as string,
	);
	if (includingTaxYen < excludingTaxYen)
		throw new Error(
			"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN must not be less than PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
		);
	return {
		id: PAID_PLAN_ID,
		monthlyAmountExcludingTaxYen: excludingTaxYen,
		monthlyAmountIncludingTaxYen: includingTaxYen,
		includedMeetingMinutes: wholeNumberOf(
			"PAID_PLAN_INCLUDED_MEETING_MINUTES",
			env.PAID_PLAN_INCLUDED_MEETING_MINUTES as string,
		),
		billingPeriod: "monthly",
		stripePriceId: env.PAID_PLAN_STRIPE_PRICE_ID as string,
		stripeTaxRateId: env.PAID_PLAN_STRIPE_TAX_RATE_ID as string,
	};
};

const paidSignUpModeOf = (
	env: PaidSignUpEnvironment,
): "true" | "invited" | null => {
	const value = env.PAID_SIGN_UP_ENABLED;
	if (value === undefined || value === "" || value === "false" || value === "0")
		return null;
	if (value === "true" || value === "1") return "true";
	if (value === "invited") return "invited";
	throw new Error(
		'PAID_SIGN_UP_ENABLED must be "true", "1", "false", "0", "invited" or empty',
	);
};

const invitedEmailsOf = (value: string | undefined) =>
	new Set(
		(value ?? "")
			.split(",")
			.map((email) => email.trim().toLowerCase())
			.filter(Boolean),
	);

export function isPaidSignUpInvitedEmailAllowed(
	env: PaidSignUpEnvironment,
	email: string,
): boolean {
	return (
		paidSignUpModeOf(env) !== "invited" ||
		invitedEmailsOf(env.PAID_SIGN_UP_INVITED_EMAILS).has(
			email.trim().toLowerCase(),
		)
	);
}

export function isPaidSignUpInvited(env: PaidSignUpEnvironment): boolean {
	return paidSignUpModeOf(env) === "invited";
}

const paidPlanEnvironmentNames = [
	"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
	"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
	"PAID_PLAN_INCLUDED_MEETING_MINUTES",
	"PAID_PLAN_STRIPE_PRICE_ID",
	"PAID_PLAN_STRIPE_TAX_RATE_ID",
] as const;

export function readPaidPlans(env: PaidSignUpEnvironment): Plan[] {
	paidSignUpModeOf(env);
	const missing = paidPlanEnvironmentNames.filter((name) => !env[name]);
	if (missing.length === paidPlanEnvironmentNames.length) return [];
	if (missing.length > 0)
		throw new Error(
			`PAID_PLAN values are partly missing: ${missing.join(", ")}`,
		);
	return [readPaidPlan(env)];
}

export function readPaidSignUpConfig(
	env: PaidSignUpEnvironment,
): PaidSignUpConfig | null {
	const mode = paidSignUpModeOf(env);
	if (mode === null) return null;
	const missing = paidSignUpRequiredEnvironmentNames.filter(
		(name) => !env[name as keyof PaidSignUpEnvironment],
	);
	if (missing.length > 0)
		throw new Error(
			`PAID_SIGN_UP_ENABLED is set but these values are missing: ${missing.join(", ")}`,
		);
	return {
		appBaseUrl: env.APP_BASE_URL as string,
		stripeSecretKey: env.STRIPE_SECRET_KEY as string,
		stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET as string,
		plans: [readPaidPlan(env)],
	};
}
