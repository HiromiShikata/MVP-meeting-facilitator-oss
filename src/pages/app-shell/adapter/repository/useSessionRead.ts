import { useEffect, useState } from "react";
import { facilitatorApiClient } from "../../../../adapter/repository/http/facilitatorApiClient";
import type { PermissionKey } from "../../../../domain/entity/Permission";
import type { TenantAccessStop } from "../../../../domain/entity/TenantAccessStop";
import { SESSION_CHANGED_EVENT } from "../../domain/sessionChanged";
export type Session = {
	name: string;
	email: string;
	tenantName: string;
	tenantSlug: string;
	isSuperAdmin: boolean;
	permissions: PermissionKey[];
	paidSignUpEnabled: boolean;
	tenantAccessStop: TenantAccessStop | null;
};
type SessionState = { session: Session | null; loading: boolean };
export function useSessionRead(): SessionState {
	const [state, setState] = useState<SessionState>({
		session: null,
		loading: true,
	});
	useEffect(() => {
		const read = () =>
			facilitatorApiClient<
				Omit<Session, "paidSignUpEnabled" | "tenantAccessStop"> & {
					paidSignUpEnabled?: boolean;
					tenantAccessStop?: TenantAccessStop | null;
				}
			>("/me")
				.then((body) =>
					setState({
						session: {
							...body,
							paidSignUpEnabled: body.paidSignUpEnabled === true,
							tenantAccessStop: body.tenantAccessStop ?? null,
						},
						loading: false,
					}),
				)
				.catch(() => setState({ session: null, loading: false }));
		void read();
		window.addEventListener(SESSION_CHANGED_EVENT, read);
		return () => window.removeEventListener(SESSION_CHANGED_EVENT, read);
	}, []);
	return state;
}
