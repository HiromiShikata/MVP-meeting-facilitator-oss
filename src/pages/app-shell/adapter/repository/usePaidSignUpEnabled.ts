import { useEffect, useState } from "react";
import { facilitatorApiClient } from "../../../../adapter/repository/http/facilitatorApiClient";
export function usePaidSignUpEnabled(): boolean | null {
	const [enabled, setEnabled] = useState<boolean | null>(null);
	useEffect(() => {
		facilitatorApiClient<{ paidSignUpEnabled?: boolean }>("/auth/config")
			.then((config) => setEnabled(config.paidSignUpEnabled === true))
			.catch(() => setEnabled(false));
	}, []);
	return enabled;
}
