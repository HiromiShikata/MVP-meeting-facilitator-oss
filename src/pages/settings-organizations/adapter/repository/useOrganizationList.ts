import { useEffect, useState } from "react";

export function useOrganizationList<T>(path: string) {
	const [data, setData] = useState<T | null>(null);
	useEffect(() => {
		let active = true;
		fetch(`/api${path}`, { credentials: "include" })
			.then((response) => response.json() as Promise<T>)
			.then((value) => {
				if (active) setData(value);
			});
		return () => {
			active = false;
		};
	}, [path]);
	return data;
}
