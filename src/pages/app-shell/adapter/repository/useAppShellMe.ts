import { useEffect, useState } from "react";
import { facilitatorApiClient } from "../../../../adapter/repository/http/facilitatorApiClient";
export type AppShellMe = { name: string; email: string; tenantName: string };
export function useAppShellMe() {
	const [me, setMe] = useState<AppShellMe | null>(null);
	useEffect(() => {
		facilitatorApiClient<AppShellMe>("/me")
			.then(setMe)
			.catch(() => undefined);
	}, []);
	return me;
}
