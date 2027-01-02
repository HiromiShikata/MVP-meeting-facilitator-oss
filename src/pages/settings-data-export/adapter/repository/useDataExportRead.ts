import { useCallback, useEffect, useState } from "react";
import type { TenantDataExportItem } from "../../domain/TenantDataExportView";
import { listDataExports } from "./dataExportRequests";

export function useDataExportRead() {
	const [items, setItems] = useState<TenantDataExportItem[] | null>(null);
	const [failure, setFailure] = useState<unknown>(null);
	const reload = useCallback(
		() =>
			listDataExports()
				.then((response) => {
					setItems(response.items);
					setFailure(null);
				})
				.catch((reason: unknown) => setFailure(reason)),
		[],
	);
	useEffect(() => {
		void reload();
	}, [reload]);
	return { items, failure, reload };
}
