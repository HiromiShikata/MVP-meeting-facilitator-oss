import { execFileSync } from "node:child_process";
import { webcrypto } from "node:crypto";

const email = process.env.SUPERADMIN_EMAIL;
const password = process.env.SUPERADMIN_PASSWORD;
if (!email || !password)
	throw new Error("SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD are required");

const encoder = new TextEncoder();
const salt = webcrypto.getRandomValues(new Uint8Array(16));
const key = await webcrypto.subtle.importKey(
	"raw",
	encoder.encode(password),
	"PBKDF2",
	false,
	["deriveBits"],
);
const bits = await webcrypto.subtle.deriveBits(
	{ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
	key,
	256,
);
const base64 = (bytes) => Buffer.from(bytes).toString("base64");
const hash = `pbkdf2_sha256$100000$${base64(salt)}$${base64(bits)}`;
const quote = (value) => `'${value.replaceAll("'", "''")}'`;
const now = new Date().toISOString();
const sql = `INSERT INTO users (id,tenant_id,name,email,password_hash,status,created_at) SELECT lower(hex(randomblob(16))),id,'SuperAdmin',${quote(email)},${quote(hash)},'active',${quote(now)} FROM tenants WHERE slug='kakuu' AND NOT EXISTS (SELECT 1 FROM users WHERE email=${quote(email)}); INSERT INTO user_role_grants (user_id,tenant_id,role_id,viewable_organization_ids_json,include_children) SELECT u.id,u.tenant_id,r.id,'[]',0 FROM users u JOIN roles r ON r.tenant_id=u.tenant_id AND r.fixed='superAdmin' WHERE u.email=${quote(email)} AND NOT EXISTS (SELECT 1 FROM user_role_grants g WHERE g.user_id=u.id AND g.role_id=r.id);`;

const remote = process.argv.includes("--remote");
const printOnly = process.argv.includes("--print");
if (printOnly) {
	console.log(sql);
} else {
	const args = [
		"wrangler",
		"d1",
		"execute",
		"facilitator-mvp",
		...(remote ? ["--remote"] : ["--local"]),
		"--command",
		sql,
	];
	execFileSync("npx", args, { stdio: "inherit" });
}
