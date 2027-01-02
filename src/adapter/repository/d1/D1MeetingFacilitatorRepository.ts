import type { MeetingFacilitator } from "../../../domain/entity/MeetingFacilitator";
import type { MeetingFacilitatorRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
const map = (r: Record<string, unknown>): MeetingFacilitator =>
	({
		...r,
		id: String(r.id),
		tenantId: String(r.tenant_id),
		name: String(r.name),
		purpose: String(r.purpose),
		inviteEmail: String(r.invite_email),
		voice: String(r.voice),
		isDefault: Boolean(r.is_default),
		iconKey: (r.icon_key as string | null) ?? null,
		cameraImageKey: (r.camera_image_key as string | null) ?? null,
		lines: JSON.parse(String(r.lines_json)),
		facilitation: JSON.parse(String(r.facilitation_json)),
		joinCondition: String(r.join_condition),
		joinTiming: String(r.join_timing),
		consentCriterion: String(r.consent_criterion),
	}) as MeetingFacilitator;
export class D1MeetingFacilitatorRepository
	implements MeetingFacilitatorRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}
	async listByTenant(t: string) {
		return (
			await this.db
				.prepare(
					"SELECT * FROM meeting_facilitators WHERE tenant_id = ? ORDER BY id",
				)
				.bind(t)
				.all()
		).results.map(map);
	}
	async findById(id: string) {
		const r = await this.db
			.prepare("SELECT * FROM meeting_facilitators WHERE id = ?")
			.bind(id)
			.first();
		return r ? map(r) : null;
	}
	async save(f: MeetingFacilitator) {
		await this.db
			.prepare(
				"INSERT INTO meeting_facilitators VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,purpose=excluded.purpose,invite_email=excluded.invite_email,voice=excluded.voice,is_default=excluded.is_default,icon_key=excluded.icon_key,camera_image_key=excluded.camera_image_key,lines_json=excluded.lines_json,facilitation_json=excluded.facilitation_json,join_condition=excluded.join_condition,join_timing=excluded.join_timing,consent_criterion=excluded.consent_criterion",
			)
			.bind(
				f.id,
				f.tenantId,
				f.name,
				f.purpose,
				f.inviteEmail,
				f.voice,
				f.isDefault ? 1 : 0,
				f.iconKey,
				f.cameraImageKey,
				JSON.stringify(f.lines),
				JSON.stringify(f.facilitation),
				f.joinCondition,
				f.joinTiming,
				f.consentCriterion,
			)
			.run();
	}
}
