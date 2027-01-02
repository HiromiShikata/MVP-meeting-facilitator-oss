import { useRef, useState } from "react";
import { apiFailureMessage } from "./apiFailureMessage";

export function useSingleAction() {
	const running = useRef(false);
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const run = (action: () => Promise<unknown>) => {
		if (running.current) return;
		running.current = true;
		setBusy(true);
		setErrorMessage(null);
		action()
			.catch((failure: unknown) => setErrorMessage(apiFailureMessage(failure)))
			.finally(() => {
				running.current = false;
				setBusy(false);
			});
	};
	return { busy, errorMessage, run };
}
