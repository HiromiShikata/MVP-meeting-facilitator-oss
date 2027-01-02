import { describeTenantMeetingMinuteReservationRepositoryContract } from "./tenantMeetingMinuteReservationRepositoryContract";
import {
	InMemoryTenantMeetingMinuteReservationRepository,
	InMemoryTenantUsageRepository,
} from "./tenantContractInMemoryRepositories";

describeTenantMeetingMinuteReservationRepositoryContract("InMemory", () => {
	const usages = new InMemoryTenantUsageRepository();
	return {
		reservations: new InMemoryTenantMeetingMinuteReservationRepository(usages),
		usages,
	};
});
