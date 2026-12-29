import { useEffect, useRef, useState } from "react";
import { apiFailureMessage } from "../../../../adapter/presentation/apiFailureMessage";
import type { TenantDataExportFileList } from "../../domain/TenantDataExportView";
import { listDataExportFiles } from "./dataExportRequests";

export function useDataExportFilesRead(ids: string[]) {
	const [lists, setLists] = useState<Record<string, TenantDataExportFileList>>(
		{},
	);
	const requested = useRef(new Set<string>());
	const key = ids.join("\n");
	useEffect(() => {
		for (const id of key === "" ? [] : key.split("\n")) {
			if (requested.current.has(id)) continue;
			requested.current.add(id);
			const store = (list: TenantDataExportFileList) =>
				setLists((current) => ({ ...current, [id]: list }));
			store({ state: "loading" });
			listDataExportFiles(id)
				.then((response) => store({ state: "loaded", files: response.items }))
				.catch((failure: unknown) =>
					store({ state: "failed", message: apiFailureMessage(failure) }),
				);
		}
	}, [key]);
	return lists;
}
