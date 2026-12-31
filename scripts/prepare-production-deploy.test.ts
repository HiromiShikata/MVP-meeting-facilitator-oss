import { copyFile, readFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const variables = { CLOUDFLARE_D1_DATABASE_ID:"made-up-d1", APP_BASE_URL:"https://fictional.example", SES_REGION:"us-east-1", MAIL_FROM_ADDRESS:"fictional@example.test", PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN:"1000", PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN:"1100", PAID_PLAN_INCLUDED_MEETING_MINUTES:"60", PAID_PLAN_STRIPE_PRICE_ID:"price_test", PAID_PLAN_STRIPE_TAX_RATE_ID:"tax_test", VOICE_COST_LIMIT_USD:"10.5", PAID_SIGN_UP_ENABLED:"1" };
const run = async (environment: Record<string,string>) => {
 const directory = await mkdtemp(join(tmpdir(), "facilitator-deploy-")); const path = join(directory,"wrangler.toml"); await copyFile("wrangler.toml",path);
 try { const result = await execFileAsync("node",["scripts/prepare-production-deploy.mjs",path],{env:{PATH:process.env.PATH??"",...environment}}); return {code:0,stdout:result.stdout,stderr:result.stderr,path}; } catch (error) { const e=error as {code:number;stdout?:string;stderr?:string}; return {code:e.code,stdout:e.stdout??"",stderr:e.stderr??"",path}; }
};
describe("prepare production deploy", () => {
 it("writes every deploy variable and FACILITATOR_URL with TOML escaping", async () => { const result=await run(variables); const toml=await readFile(result.path,"utf8"); expect(result.code).toBe(0); for(const [name,value] of Object.entries(variables).filter(([name])=>name!=="CLOUDFLARE_D1_DATABASE_ID")) expect(toml).toContain(`${name} = "${value}"`); expect(toml).toContain('FACILITATOR_URL = "https://fictional.example"'); expect(toml).toContain('database_id = "made-up-d1"'); });
 it("does not require deploy variables in the prepare step", async () => { const result=await run({CLOUDFLARE_D1_DATABASE_ID:"made-up-d1"}); expect(result.code).toBe(0); });
});

describe("production deploy declarations", () => {
 it("declares the custom domain", async () => { expect(await readFile("wrangler.toml","utf8")).toContain('routes = [{ pattern = "facilitator.uminoseisaku.com", custom_domain = true }]'); });
 it("passes repository variables and account variable to deployment", async () => { const workflow=await readFile(".github/workflows/deploy.yml","utf8"); expect(workflow).toContain("CLOUDFLARE_ACCOUNT_ID: \"${{ vars.CLOUDFLARE_ACCOUNT_ID }}\""); for(const name of ["APP_BASE_URL","SES_REGION","MAIL_FROM_ADDRESS","PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN","PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN","PAID_PLAN_INCLUDED_MEETING_MINUTES","PAID_PLAN_STRIPE_PRICE_ID","PAID_PLAN_STRIPE_TAX_RATE_ID","VOICE_COST_LIMIT_USD","PAID_SIGN_UP_ENABLED"]) expect(workflow).toContain(name + ': \"${{ vars.' + name + ' }}\"'); });
});
