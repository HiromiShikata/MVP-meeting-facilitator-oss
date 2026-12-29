import { execFileSync } from "node:child_process";
import { webcrypto } from "node:crypto";

const email = process.env.SEED_SUPERADMIN_EMAIL;
const password = process.env.SEED_SUPERADMIN_PASSWORD;
if (!email || !password)
	throw new Error(
		"SEED_SUPERADMIN_EMAIL and SEED_SUPERADMIN_PASSWORD are required",
	);
const accountEmail = email;
const seedTenantCompanyName = process.env.SEED_TENANT_COMPANY_NAME;
const seedTenantSlug = process.env.SEED_TENANT_SLUG;
const seedTenantMailDomain = process.env.SEED_TENANT_MAIL_DOMAIN;
for (const [name, value] of Object.entries({
	SEED_TENANT_COMPANY_NAME: seedTenantCompanyName,
	SEED_TENANT_SLUG: seedTenantSlug,
	SEED_TENANT_MAIL_DOMAIN: seedTenantMailDomain,
}))
	if (!value) throw new Error(name);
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
const tenantId = webcrypto.randomUUID();
const roleId = "owner";
const superAdminRoleId = "super-admin";
const userId = webcrypto.randomUUID();
const now = new Date().toISOString();
const defaultLines = (companyName, facilitatorName) =>
	[
		[
			"selfIntroduction",
			`こんにちは、${companyName}の${facilitatorName}です。`,
		],
		[
			"consentBoth",
			"議事録の作成のために録画と文字起こしを行って良いでしょうか？",
		],
		["consentTranscriptOnly", "では文字起こしはよろしいでしょうか？"],
		["grantedBoth", "ありがとうございます。では開始させていただきます。"],
		[
			"grantedTranscriptOnly",
			"ありがとうございます。では文字起こしだけ開始させていただきます。",
		],
		[
			"refusedBoth",
			"承知いたしました。録画も文字起こしもいたしません。それでは失礼いたします。",
		],
		["notHeard", "すみません、もう一度お伺いしてもよろしいでしょうか？"],
		[
			"stopRequested",
			"承知いたしました。録画と文字起こしを止めて、これまでの記録も削除いたします。",
		],
		["askedIfRobot", "はい、ロボットです。"],
		[
			"joinedLate",
			"途中から失礼いたします。この会議は議事録の作成のために録画と文字起こしを行っています。よろしいでしょうか？",
		],
		[
			"agendaConfirmation",
			"本日の進め方を確認させてください。最初に議題を確認し、終了の5分前からまとめに入ります。",
		],
		["timeRemaining", "残り10分です。"],
		[
			"wrapUp",
			"そろそろお時間なのでまとめに入りたいのですが、よろしいでしょうか？",
		],
		["closing", "本日はありがとうございました。これで失礼いたします。"],
	].map(([sceneKey, text]) => ({ sceneKey, text, reading: null }));
const facilitatorLines = quote(
	JSON.stringify(
		defaultLines(seedTenantCompanyName, "ファシリテーションボット"),
	),
);
const sql = `INSERT OR IGNORE INTO tenants (id, company_name, slug, created_at) VALUES (${quote(tenantId)}, ${quote(seedTenantCompanyName)}, ${quote(seedTenantSlug)}, ${quote(now)}); UPDATE tenants SET company_name=${quote(seedTenantCompanyName)}, mail_domain=${quote(seedTenantMailDomain)}, status='active' WHERE slug=${quote(seedTenantSlug)}; INSERT OR IGNORE INTO organizations (id, tenant_id, name, parent_id) SELECT 'root', id, ${quote(seedTenantCompanyName)}, NULL FROM tenants WHERE slug=${quote(seedTenantSlug)}; INSERT OR IGNORE INTO roles (id, tenant_id, name, fixed, permissions_json) SELECT ${quote(roleId)}, id, 'Owner', 'owner', '["viewMeetingRecords","editMinutes","deleteMeetingRecords","manageFacilitators","manageOrganizationsAndUsers","manageRoles","manageTenantSettings"]' FROM tenants WHERE slug=${quote(seedTenantSlug)}; UPDATE roles SET fixed='owner',permissions_json='["viewMeetingRecords","editMinutes","deleteMeetingRecords","manageFacilitators","manageOrganizationsAndUsers","manageRoles","manageTenantSettings"]' WHERE tenant_id=(SELECT id FROM tenants WHERE slug=${quote(seedTenantSlug)}) AND name='Owner'; INSERT OR IGNORE INTO roles (id, tenant_id, name, fixed, permissions_json) SELECT ${quote(superAdminRoleId)}, id, 'SuperAdmin', 'superAdmin', '[]' FROM tenants WHERE slug=${quote(seedTenantSlug)}; INSERT OR IGNORE INTO users (id, tenant_id, name, email, password_hash, created_at) SELECT ${quote(userId)}, id, '青山花子', ${quote(accountEmail)}, ${quote(hash)}, ${quote(now)} FROM tenants WHERE slug=${quote(seedTenantSlug)}; UPDATE users SET name='青山花子',status='active',organization_id='root' WHERE tenant_id=(SELECT id FROM tenants WHERE slug=${quote(seedTenantSlug)}) AND email=${quote(accountEmail)}; INSERT OR IGNORE INTO user_organizations (user_id, organization_id) SELECT u.id, 'root' FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE t.slug=${quote(seedTenantSlug)} AND u.email=${quote(accountEmail)}; INSERT OR IGNORE INTO user_role_grants (user_id, tenant_id, role_id, viewable_organization_ids_json, include_children) SELECT u.id,u.tenant_id,r.id,'["root"]',1 FROM users u JOIN tenants t ON t.id=u.tenant_id JOIN roles r ON r.tenant_id=t.id AND r.name='Owner' WHERE t.slug=${quote(seedTenantSlug)} AND u.email=${quote(accountEmail)};`;
const seededSql = `${sql} INSERT OR IGNORE INTO user_role_grants (user_id,tenant_id,role_id,viewable_organization_ids_json,include_children) SELECT u.id,u.tenant_id,r.id,'[]',0 FROM users u JOIN tenants t ON t.id=u.tenant_id JOIN roles r ON r.tenant_id=t.id AND r.name='SuperAdmin' WHERE t.slug=${quote(seedTenantSlug)} AND u.email=${quote(accountEmail)}; INSERT OR IGNORE INTO meeting_facilitators (id,tenant_id,name,purpose,invite_email,voice,is_default,lines_json,facilitation_json,join_condition,join_timing,consent_criterion) SELECT 'facilitator',id,'ファシリテーションボット','商談',${quote(`sales@facilitator.${seedTenantMailDomain}`)},'marin',1,${facilitatorLines},'{"opening":"挨拶と目的の確認","agendaHandOff":"相手の課題を伺う","timeKeeping":"終了の10分前に残り時間を伝え、5分前にまとめに入る","closing":"提案と次の一歩の確認","free":"相手の話を遮らない。価格の質問には答えず担当者に渡す"}','always','atStart','oneExternalParticipant' FROM tenants WHERE slug=${quote(seedTenantSlug)}; INSERT OR IGNORE INTO meeting_facilitators (id,tenant_id,name,purpose,invite_email,voice,is_default,lines_json,facilitation_json,join_condition,join_timing,consent_criterion) SELECT 'timekeeper',id,'タイムキーパー','ディスカッションのタイムキーピング',${quote(`timekeeper@facilitator.${seedTenantMailDomain}`)},'marin',0,'[]','{"opening":"冒頭に議題と時間配分を確認する","agendaHandOff":"議題ごとの残り時間を伝える","timeKeeping":"時間を超えたら次の議題へ渡す","closing":"","free":""}','always','atStart','oneExternalParticipant' FROM tenants WHERE slug=${quote(seedTenantSlug)}; INSERT OR IGNORE INTO meeting_facilitators (id,tenant_id,name,purpose,invite_email,voice,is_default,lines_json,facilitation_json,join_condition,join_timing,consent_criterion) SELECT 'brainstorm',id,'ブレストファシリテーター','ブレインストーミング',${quote(`brainstorm@facilitator.${seedTenantMailDomain}`)},'marin',0,'[]','{"opening":"お題の確認","agendaHandOff":"批判しない発散","timeKeeping":"まとめる収束","closing":"次の行動","free":""}','always','atStart','oneExternalParticipant' FROM tenants WHERE slug=${quote(seedTenantSlug)};`;
const wranglerArguments = [
	"wrangler",
	"d1",
	"execute",
	"facilitator-mvp",
	"--local",
	...(process.env.E2E_PERSIST_DIR
		? ["--persist-to", process.env.E2E_PERSIST_DIR]
		: []),
	"--command",
	seededSql,
];
execFileSync("npx", wranglerArguments, { stdio: "inherit" });
