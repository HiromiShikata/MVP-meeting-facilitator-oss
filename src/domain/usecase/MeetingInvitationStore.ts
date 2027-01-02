import type { CalendarInvitation } from "../entity/CalendarInvitation";
import type { MeetingStatus } from "../entity/MeetingStatus";
import type {
	MeetingRepository,
	MeetingFacilitatorRepository,
	OrganizationRepository,
	TenantRepository,
	UserRepository,
} from "./adapter-interface/repository";
import { MeetingInvitationReceive } from "./MeetingInvitationReceive";
export class MeetingInvitationStore {
	constructor(
		private readonly deps: {
			botAddress: string;
			tenants: Pick<TenantRepository, "findBySlug">;
			meetings: Pick<
				MeetingRepository,
				| "findByCalendarEventId"
				| "findById"
				| "saveFromInvitation"
				| "replaceParticipants"
			>;
			facilitators: Pick<MeetingFacilitatorRepository, "listByTenant">;
			users: Pick<UserRepository, "listByTenant">;
			organizations: Pick<OrganizationRepository, "listByTenant">;
		},
	) {}
	async run(
		invitation: CalendarInvitation,
	): Promise<
		| { outcome: "stored"; meetingId: string; status: MeetingStatus }
		| { outcome: "tenantNotFound" }
		| { outcome: "tenantStopped" }
	> {
		const tenant = await this.deps.tenants.findBySlug(invitation.tenantSlug);
		if (!tenant) return { outcome: "tenantNotFound" };
		if (tenant.status === "stopped") return { outcome: "tenantStopped" };
		const existing = await this.deps.meetings.findByCalendarEventId(
			tenant.id,
			invitation.calendarEventId,
		);
		const facilitators = await this.deps.facilitators.listByTenant(tenant.id);
		const users = await this.deps.users.listByTenant(tenant.id);
		const topLevelOrganizations = (
			await this.deps.organizations.listByTenant(tenant.id)
		).filter((organization) => organization.parentId === null);
		const result = await MeetingInvitationReceive({
			botAddress: this.deps.botAddress,
			...invitation,
			existingMeeting: existing,
			tenant,
			users,
			defaultFacilitatorId: facilitators.find((f) => f.isDefault)?.id ?? null,
			rootOrganizationId:
				topLevelOrganizations.length === 1
					? (topLevelOrganizations[0]?.id ?? null)
					: null,
		});
		const saveResult = await this.deps.meetings.saveFromInvitation(
			result.meeting,
		);
		if (saveResult === "saved")
			await this.deps.meetings.replaceParticipants(
				result.meeting.id,
				result.participants,
			);
		const stored = await this.deps.meetings.findById(result.meeting.id);
		return {
			outcome: "stored",
			meetingId: result.meeting.id,
			status: stored?.status ?? result.meeting.status,
		};
	}
}
