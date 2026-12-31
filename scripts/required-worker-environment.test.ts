import { describe, expect, it } from "vitest";
import { requiredDeploySecretNames, requiredDeployVariableNames, optionalDeployVariableNames } from "./required-worker-environment.mjs";

describe("production environment contract", () => {
 it("defines deploy variables and optional switch", () => {
  expect([...requiredDeployVariableNames]).toEqual(["APP_BASE_URL","SES_REGION","MAIL_FROM_ADDRESS","PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN","PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN","PAID_PLAN_INCLUDED_MEETING_MINUTES","PAID_PLAN_STRIPE_PRICE_ID","PAID_PLAN_STRIPE_TAX_RATE_ID","VOICE_COST_LIMIT_USD"]);
  expect([...optionalDeployVariableNames]).toEqual(["PAID_SIGN_UP_ENABLED"]);
 });
 it.each([
  [false,["SECRET_ENCRYPTION_KEY","BOT_API_TOKEN","BOT_PROFILE_ENCRYPTION_KEY","OPENAI_API_KEY"]],
  [true,["SECRET_ENCRYPTION_KEY","BOT_API_TOKEN","BOT_PROFILE_ENCRYPTION_KEY","OPENAI_API_KEY","CODE_HASH_KEY","SES_ACCESS_KEY_ID","SES_SECRET_ACCESS_KEY","OPERATOR_EMAIL","STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET"]],
 ] as const)("requires the correct Worker secrets when paid sign-up is %s", (enabled, expected) => {
  expect(requiredDeploySecretNames(enabled)).toEqual(expected);
 });
});
