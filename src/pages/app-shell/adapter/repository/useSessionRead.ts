import { useEffect, useState } from "react";
import { facilitatorApiClient } from "../../../../adapter/repository/http/facilitatorApiClient";
export type Session = {
	name: string;
	email: string;
	tenantName: string;
	tenantSlug: string;
	isSuperAdmin: boolean;
};
type SessionState = { session: Session | null; loading: boolean };
export function useSessionRead(): SessionState {
	const [state, setState] = useState<SessionState>({
		session: null,
		loading: true,
	});
	useEffect(() => {
		facilitatorApiClient<Session>("/me")
			.then((session) => setState({ session, loading: false }))
			.catch(() => setState({ session: null, loading: false }));
	}, []);
	return state;
}
