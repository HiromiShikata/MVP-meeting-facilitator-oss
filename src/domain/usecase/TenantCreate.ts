import { PERMISSION_KEYS } from "../entity/Permission";
import type {
	RoleRepository,
	TenantRepository,
	Clock,
	OrganizationRepository,
	MeetingFacilitatorRepository,
} from "./adapter-interface/repository";
import { FacilitatorDefaultLinesCreate } from "./FacilitatorDefaultLinesCreate";
export async function TenantCreate(
	deps: {
		tenants: TenantRepository;
		roles: RoleRepository;
		clock: Clock;
		newTenantId: () => string;
		organizations?: OrganizationRepository;
		facilitators?: MeetingFacilitatorRepository;
		botAddress?: string;
	},
	input: {
		slug: string;
		companyName: string;
		ownerEmail?: string;
		botAddress: string;
	},
) {
	if (!/^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/.test(input.slug))
		return { ok: false as const, reason: "slugInvalid" as const };
	if (await deps.tenants.findBySlug(input.slug))
		return { ok: false as const, reason: "slugDuplicated" as const };
	if (!input.companyName)
		return { ok: false as const, reason: "companyNameEmpty" as const };
	const botAddress = input.botAddress ?? deps.botAddress;
	const tenantId = deps.newTenantId();
	await deps.tenants.save({
		id: tenantId,
		slug: input.slug,
		companyName: input.companyName,
		mailDomain: input.ownerEmail?.split("@")[1]?.toLowerCase() ?? null,
		retentionDays: null,
		status: "active",
	});
	await deps.roles.save({
		id: `role-owner-${tenantId}`,
		tenantId,
		name: "Owner",
		fixed: "owner",
		permissions: [...PERMISSION_KEYS],
	});
	if (deps.organizations)
		await deps.organizations.replaceAllByTenant(tenantId, [
			{
				id: `organization-root-${tenantId}`,
				tenantId,
				name: input.companyName,
				parentId: null,
			},
		]);
	if (deps.facilitators) {
		for (const [id, name, purpose, facilitation] of [
			[
				"sales",
				"ファシリテーションボット",
				"商談",
				{
					opening: "挨拶と目的の確認",
					agendaHandOff: "相手の課題を伺う",
					timeKeeping: "終了の10分前に残り時間を伝え、5分前にまとめに入る",
					closing: "提案と次の一歩の確認",
					free: "相手の話を遮らない。価格の質問には答えず担当者に渡す",
				},
			],
			[
				"timekeeper",
				"タイムキーパー",
				"ディスカッションのタイムキーピング",
				{
					opening: "冒頭に議題と時間配分を確認する",
					agendaHandOff: "議題ごとの残り時間を伝える",
					timeKeeping: "時間を超えたら次の議題へ渡す",
					closing: "",
					free: "",
				},
			],
			[
				"brainstorm",
				"ブレストファシリテーター",
				"ブレインストーミング",
				{
					opening: "お題の確認",
					agendaHandOff: "批判しない発散",
					timeKeeping: "まとめる収束",
					closing: "次の行動",
					free: "",
				},
			],
		] as const)
			await deps.facilitators.save({
				id: `${tenantId}-${id}`,
				tenantId,
				name,
				purpose,
				inviteEmail:
					id === "sales"
						? (botAddress as string)
						: `${id}@facilitator.${input.slug}.com`,
				voice: "alloy",
				isDefault: id === "sales",
				iconKey: null,
				cameraImageKey: null,
				lines: FacilitatorDefaultLinesCreate(input.companyName, name),
				facilitation,
				joinCondition: "always",
				joinTiming: "atStart",
				consentCriterion: "oneExternalParticipant",
			});
	}
	return { ok: true as const, tenantId };
}
