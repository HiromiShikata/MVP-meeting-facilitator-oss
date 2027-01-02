import type { MeetingBotFailureReason } from "../../../domain/entity/MeetingBotFailureReason";
import type { Meeting } from "../../../domain/entity/Meeting";
import type { MeetingParticipant } from "../../../domain/entity/MeetingParticipant";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
import type { MeetingRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { MeetingCameraImageUnavailableReason } from "../../../domain/entity/MeetingCameraImageUnavailableReason";
const map = (r: Record<string, unknown>): Meeting => ({
	id: String(r.id),
	tenantId: String(r.tenant_id),
	organizationId: String(r.organization_id),
	calendarEventId: String(r.calendar_event_id),
	title: String(r.title),
	startsAt: String(r.starts_at),
	endsAt: String(r.ends_at),
	meetUrl: String(r.meet_url),
	status: r.status as Meeting["status"],
	facilitatorId: (r.facilitator_id as string | null) ?? null,
	...(r.started_at_iso ? { startedAtIso: String(r.started_at_iso) } : {}),
});
export class D1MeetingRepository implements MeetingRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}
	async listScheduledForBot(input: {
		startsAtOrBefore: string;
		endsAfter: string;
	}) {
		const result = await this.db
			.prepare(
				"SELECT * FROM meetings WHERE status = ? AND datetime(starts_at) <= datetime(?) AND datetime(ends_at) > datetime(?) ORDER BY starts_at",
			)
			.bind("scheduled", input.startsAtOrBefore, input.endsAfter)
			.all();
		return result.results.map(map);
	}
	async listByTenant(t: string) {
		return (
			await this.db
				.prepare(
					"SELECT * FROM meetings WHERE (? = '' OR tenant_id = ?) ORDER BY starts_at",
				)
				.bind(t, t)
				.all()
		).results.map(map);
	}
	async findById(id: string) {
		const r = await this.db
			.prepare("SELECT * FROM meetings WHERE id = ?")
			.bind(id)
			.first();
		return r ? map(r) : null;
	}
	async findByCalendarEventId(t: string, e: string) {
		const r = await this.db
			.prepare(
				"SELECT * FROM meetings WHERE tenant_id = ? AND calendar_event_id = ?",
			)
			.bind(t, e)
			.first();
		return r ? map(r) : null;
	}
	async save(m: Meeting) {
		await this.db
			.prepare(
				"INSERT INTO meetings (id,tenant_id,organization_id,calendar_event_id,title,starts_at,ends_at,meet_url,status,facilitator_id) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET organization_id=excluded.organization_id,title=excluded.title,starts_at=excluded.starts_at,ends_at=excluded.ends_at,meet_url=excluded.meet_url,status=excluded.status,facilitator_id=excluded.facilitator_id",
			)
			.bind(
				m.id,
				m.tenantId,
				m.organizationId,
				m.calendarEventId,
				m.title,
				m.startsAt,
				m.endsAt,
				m.meetUrl,
				m.status,
				m.facilitatorId,
			)
			.run();
	}
	async saveLiveStatus(meetingId: string, status: Meeting["status"]) {
		const result = (await this.db
			.prepare(
				"UPDATE meetings SET status = ? WHERE id = ? AND (status IN ('waitingAdmission','askingConsent','recordingAndTranscribing','transcribing') OR status = ?)",
			)
			.bind(status, meetingId, status)
			.run()) as { meta: { changes: number } };
		return result.meta.changes === 1
			? ("saved" as const)
			: ("leftUnchanged" as const);
	}
	async saveCameraImageUnavailableReason(
		meetingId: string,
		reason: MeetingCameraImageUnavailableReason,
	) {
		const result = (await this.db
			.prepare(
				"UPDATE meetings SET camera_image_unavailable_reason = ? WHERE id = ?",
			)
			.bind(reason, meetingId)
			.run()) as { meta: { changes: number } };
		return result.meta.changes === 1
			? ("saved" as const)
			: ("notFound" as const);
	}
	async findCameraImageUnavailableReason(meetingId: string) {
		const row = await this.db
			.prepare(
				"SELECT camera_image_unavailable_reason AS reason FROM meetings WHERE id = ?",
			)
			.bind(meetingId)
			.first();
		return (row?.reason as MeetingCameraImageUnavailableReason | null) ?? null;
	}
	async claimLaunch(id: string, startedAtIso: string) {
		const result = (await this.db
			.prepare(
				"UPDATE meetings SET status = 'waitingAdmission', started_at_iso = COALESCE(started_at_iso, ?) WHERE id = ? AND status = 'scheduled'",
			)
			.bind(startedAtIso, id)
			.run()) as { meta: { changes: number } };
		return result.meta.changes === 1 ? "claimed" : "notScheduled";
	}
	async saveFromInvitation(m: Meeting) {
		const result = (await this.db
			.prepare(
				"INSERT INTO meetings (id,tenant_id,organization_id,calendar_event_id,title,starts_at,ends_at,meet_url,status,facilitator_id) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET organization_id=excluded.organization_id,title=excluded.title,starts_at=excluded.starts_at,ends_at=excluded.ends_at,meet_url=excluded.meet_url,status=excluded.status,facilitator_id=excluded.facilitator_id WHERE meetings.status IN ('scheduled','notJoining')",
			)
			.bind(
				m.id,
				m.tenantId,
				m.organizationId,
				m.calendarEventId,
				m.title,
				m.startsAt,
				m.endsAt,
				m.meetUrl,
				m.status,
				m.facilitatorId,
			)
			.run()) as { meta: { changes: number } };
		return result.meta.changes === 1 ? "saved" : "leftUnchanged";
	}
	async replaceParticipants(id: string, p: MeetingParticipant[]) {
		await this.db
			.prepare("DELETE FROM meeting_participants WHERE meeting_id = ?")
			.bind(id)
			.run();
		for (const x of p)
			await this.db
				.prepare("INSERT INTO meeting_participants VALUES (?,?,?,?)")
				.bind(id, x.name, x.email, x.side)
				.run();
	}
	async listParticipants(id: string) {
		return (
			await this.db
				.prepare(
					"SELECT meeting_id as meetingId,name,email,side FROM meeting_participants WHERE meeting_id = ?",
				)
				.bind(id)
				.all()
		).results as MeetingParticipant[];
	}
	private async mark(id: string, target: "stoppedAndDeleted") {
		const result = (await this.db
			.prepare(
				"UPDATE meetings SET status = ? WHERE id = ? AND status IN ('scheduled','waitingAdmission','askingConsent','recordingAndTranscribing','transcribing')",
			)
			.bind(target, id)
			.run()) as { meta: { changes: number } };
		return result.meta.changes === 1
			? ("marked" as const)
			: ("leftUnchanged" as const);
	}
	async markFailed(id: string, reason: MeetingBotFailureReason | null) {
		const result = (await this.db
			.prepare(
				"UPDATE meetings SET status = 'failed', bot_failure_reason = ? WHERE id = ? AND status IN ('scheduled','waitingAdmission','askingConsent','recordingAndTranscribing','transcribing')",
			)
			.bind(reason, id)
			.run()) as { meta: { changes: number } };
		return result.meta.changes === 1
			? ("marked" as const)
			: ("leftUnchanged" as const);
	}
	async findBotFailureReason(meetingId: string) {
		const row = await this.db
			.prepare("SELECT bot_failure_reason AS reason FROM meetings WHERE id = ?")
			.bind(meetingId)
			.first();
		return (row?.reason as MeetingBotFailureReason | null) ?? null;
	}
	async markStoppedAndDeleted(id: string) {
		return this.mark(id, "stoppedAndDeleted");
	}
}
