import { useCallback, useEffect, useState } from "react";

export type SignUpReadState<T> =
	{ status: "loading" } | { status: "loaded"; value: T } | { status: "failed" };

export function useSignUpRead<T>(read: () => Promise<T>) {
	const [state, setState] = useState<SignUpReadState<T>>({ status: "loading" });
	const load = useCallback(() => {
		setState({ status: "loading" });
		read().then(
			(value) => setState({ status: "loaded", value }),
			() => setState({ status: "failed" }),
		);
	}, [read]);
	useEffect(() => {
		load();
	}, [load]);
	return { state, reload: load };
}
