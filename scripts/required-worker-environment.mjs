// The single definition of the environment values the Worker requires.
// The Worker (worker.ts) and the production deploy check both read this list.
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

export const paidSignUpSwitchName = "PAID_SIGN_UP_ENABLED";

// Returns the names missing from `registeredNames`, in definition order.
// `paidSignUpEnabled` adds the paid sign-up names to the required set.
export function missingRequiredEnvironmentNames({
	registeredNames,
	paidSignUpEnabled,
}) {
	const required = paidSignUpEnabled
		? [...alwaysRequiredEnvironmentNames, ...paidSignUpRequiredEnvironmentNames]
		: [...alwaysRequiredEnvironmentNames];
	const registered = new Set(registeredNames);
	return required.filter((name) => !registered.has(name));
}
