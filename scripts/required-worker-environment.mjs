export const alwaysRequiredEnvironmentNames = Object.freeze([
	"SECRET_ENCRYPTION_KEY",
	"CODE_HASH_KEY",
	"SES_REGION",
	"SES_ACCESS_KEY_ID",
	"SES_SECRET_ACCESS_KEY",
	"MAIL_FROM_ADDRESS",
	"OPERATOR_EMAIL",
]);
export const paidSignUpRequiredEnvironmentNames = Object.freeze([
	"APP_BASE_URL",
	"STRIPE_SECRET_KEY",
	"STRIPE_WEBHOOK_SECRET",
	"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
	"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
	"PAID_PLAN_INCLUDED_MEETING_MINUTES",
	"PAID_PLAN_STRIPE_PRICE_ID",
	"PAID_PLAN_STRIPE_TAX_RATE_ID",
]);
export const paidSignUpInvitedSecretName = "PAID_SIGN_UP_INVITED_EMAILS";
export const requiredDeployVariableNames = Object.freeze([
	"APP_BASE_URL",
	"SES_REGION",
	"MAIL_FROM_ADDRESS",
	"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
	"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
	"PAID_PLAN_INCLUDED_MEETING_MINUTES",
	"PAID_PLAN_STRIPE_PRICE_ID",
	"PAID_PLAN_STRIPE_TAX_RATE_ID",
	"VOICE_COST_LIMIT_USD",
]);
export const optionalDeployVariableNames = Object.freeze([
	"PAID_SIGN_UP_ENABLED",
	"FACILITATOR_ENABLED",
]);
export const paidSignUpSwitchName = "PAID_SIGN_UP_ENABLED";
export const requiredDeploySecretNames = (paidSignUpEnabled) => [
	"SECRET_ENCRYPTION_KEY",
	"BOT_API_TOKEN",
	"BOT_PROFILE_ENCRYPTION_KEY",
	"OPENAI_API_KEY",
	...(paidSignUpEnabled
		? [
				"CODE_HASH_KEY",
				"SES_ACCESS_KEY_ID",
				"SES_SECRET_ACCESS_KEY",
				"OPERATOR_EMAIL",
				"STRIPE_SECRET_KEY",
				"STRIPE_WEBHOOK_SECRET",
				...(paidSignUpEnabled === "invited"
					? [paidSignUpInvitedSecretName]
					: []),
			]
		: []),
];
export function missingRequiredEnvironmentNames({
	registeredNames,
	paidSignUpEnabled,
}) {
	const required = paidSignUpEnabled
		? [
				...alwaysRequiredEnvironmentNames,
				...paidSignUpRequiredEnvironmentNames,
				...(paidSignUpEnabled === "invited"
					? [paidSignUpInvitedSecretName]
					: []),
			]
		: [...alwaysRequiredEnvironmentNames];
	const registered = new Set(registeredNames);
	return required.filter((name) => !registered.has(name));
}
