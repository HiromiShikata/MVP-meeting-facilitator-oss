import { useEffect, useState } from "react";
import { facilitatorApiClient } from "../../../../adapter/repository/http/facilitatorApiClient";
import type { TermsDocumentKind } from "../../../../domain/entity/TermsDocument";
import type {
	TermsCurrentResponse,
	TermsDocumentReadState,
} from "../../domain/TermsDocumentReadState";

export function toTermsDocumentFailure(error: unknown): TermsDocumentReadState {
	const httpStatus =
		error instanceof Error && /^\d{3}$/.test(error.message)
			? Number(error.message)
			: null;
	if (httpStatus === 404) return { status: "notPublished" };
	if (httpStatus === 403) return { status: "forbidden" };
	return { status: "error", httpStatus };
}

export function useTermsDocumentRead(
	kind: TermsDocumentKind,
): TermsDocumentReadState {
	const [state, setState] = useState<TermsDocumentReadState>({
		status: "loading",
	});
	useEffect(() => {
		let active = true;
		facilitatorApiClient<TermsCurrentResponse>("/terms/current")
			.then((response) => {
				if (!active) return;
				const version = response.versions.find((item) => item.kind === kind);
				setState(
					version ? { status: "ready", version } : { status: "notPublished" },
				);
			})
			.catch((error: unknown) => {
				if (active) setState(toTermsDocumentFailure(error));
			});
		return () => {
			active = false;
		};
	}, [kind]);
	return state;
}
