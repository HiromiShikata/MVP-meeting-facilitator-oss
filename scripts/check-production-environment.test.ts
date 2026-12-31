import { describe, expect, it } from "vitest";
import { customDomainOf, deployVariablesOf, productionEnvironmentFindings, readProductionEnvironment } from "./check-production-environment.mjs";

const variables = { APP_BASE_URL:"https://facilitator.uminoseisaku.com", SES_REGION:"us-east-1", MAIL_FROM_ADDRESS:"fictional@example.test", PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN:"1000", PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN:"1100", PAID_PLAN_INCLUDED_MEETING_MINUTES:"60", PAID_PLAN_STRIPE_PRICE_ID:"price_test", PAID_PLAN_STRIPE_TAX_RATE_ID:"tax_test", VOICE_COST_LIMIT_USD:"10.5" };
const secrets = ["SECRET_ENCRYPTION_KEY","BOT_API_TOKEN","BOT_PROFILE_ENCRYPTION_KEY","OPENAI_API_KEY","CODE_HASH_KEY","SES_ACCESS_KEY_ID","SES_SECRET_ACCESS_KEY","OPERATOR_EMAIL","STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET"];
const complete = { secretNames: secrets, registeredNames: [], plainTextValues: {}, deployVariables: { ...variables, PAID_SIGN_UP_ENABLED:"true", FACILITATOR_URL:variables.APP_BASE_URL }, customDomain:"facilitator.uminoseisaku.com" };

describe("production environment findings", () => {
 it("reads vars and custom domain from TOML", async () => { const toml=await (await import("node:fs/promises")).readFile("wrangler.toml","utf8"); expect(customDomainOf(toml)).toBe("facilitator.uminoseisaku.com"); expect(deployVariablesOf(toml)).toEqual({}); });
 it("passes a complete paid production environment", () => { expect(productionEnvironmentFindings(complete)).toEqual({paidSignUpEnabled:true,missing:[],conflicting:[],invalid:[],mailSenderOverride:[]}); });
 it("requires deploy variables even when an old Worker has plain values", () => { const finding=productionEnvironmentFindings({...complete, deployVariables:{}, plainTextValues:variables}); expect(finding.missing).toEqual(expect.arrayContaining(Object.keys(variables))); });
 it("reports missing paid secrets only when enabled", () => { const finding=productionEnvironmentFindings({...complete,secretNames:secrets.slice(0,4)}); expect(finding.missing).toEqual(expect.arrayContaining(secrets.slice(4))); });
 it.each([
  ["PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN","0"],["PAID_PLAN_MONTHLY_MONTHLY_INCLUDING_TAX_YEN","1100"],["PAID_PLAN_INCLUDED_MEETING_MINUTES","-1"],["PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN","1099"],["APP_BASE_URL","https://other.example"],["PAID_SIGN_UP_ENABLED","yes"],
 ] as const)("reports invalid %s", (name,value) => { const deploy={...complete.deployVariables,[name]:value}; expect(productionEnvironmentFindings({...complete,deployVariables:deploy}).invalid).toContain(name.replace("PAID_PLAN_MONTHLY_MONTHLY_INCLUDING_TAX_YEN","PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN")); });
 it("reports conflicting secret names and MAIL_SENDER overrides", () => { const finding=productionEnvironmentFindings({...complete,secretNames:[...secrets,"APP_BASE_URL","FACILITATOR_URL","PAID_SIGN_UP_ENABLED","MAIL_SENDER"],registeredNames:["MAIL_SENDER"]}); expect(finding.conflicting).toEqual(expect.arrayContaining(["APP_BASE_URL","FACILITATOR_URL","PAID_SIGN_UP_ENABLED"])); expect(finding.mailSenderOverride).toEqual(["MAIL_SENDER"]); });
});

describe("readProductionEnvironment", () => {
 it("returns empty environment for a not-deployed Worker", async () => { const fetchFunction=async()=>new Response(JSON.stringify({errors:[{code:10007}]}),{status:404}); expect(await readProductionEnvironment({fetchFunction,token:"test-token",accountId:"test-account",scriptName:"facilitator-mvp"})).toEqual({secretNames:[],registeredNames:[],plainTextValues:{}}); });
});
