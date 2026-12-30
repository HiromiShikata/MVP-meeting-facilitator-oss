import { LoadingStatus } from "../../components/ui";
import { useEffect, useState } from "react";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import type { MeetingFacilitator } from "../../domain/entity/MeetingFacilitator";
import FacilitatorDetailPresentation from "./adapter/presentation/FacilitatorDetailPresentation";
import { useDocumentTitle } from "../useDocumentTitle";

type Tab = "basic" | "lines" | "facilitation" | "meetings";
export default function FacilitatorDetailPage({
	tenantSlug,
	facilitatorId,
	tab,
}: {
	tenantSlug: string;
	facilitatorId: string;
	tab: Tab;
}) {
	const [facilitator, setFacilitator] = useState<MeetingFacilitator | null>(
		null,
	);
	useDocumentTitle(facilitator?.name ?? "ファシリテーター詳細");
	useEffect(() => {
		void facilitatorApiClient<MeetingFacilitator>(
			`/facilitators/${facilitatorId}`,
		).then(setFacilitator);
	}, [facilitatorId]);
	if (!facilitator) return <LoadingStatus />;
	const save = (
		value: MeetingFacilitator,
		settings?: {
			joinCondition: string;
			joinTiming: string;
			consentCriterion: string;
		},
	) =>
		void facilitatorApiClient(`/facilitators/${facilitatorId}`, {
			method: "PUT",
			body: JSON.stringify(settings ? { ...value, ...settings } : value),
		});
	const preview = async (sceneKey: string, offerSdp: string | undefined) => {
		const response = await facilitatorApiClient<{ answerSdp?: string }>(
			`/facilitators/${facilitatorId}/voice-preview`,
			{ method: "POST", body: JSON.stringify({ sceneKey, offerSdp }) },
		);
		return response.answerSdp;
	};
	const upload = async (kind: "icon" | "camera", file: File) => {
		await facilitatorApiClient(
			`/facilitators/${facilitatorId}/images/${kind}`,
			{ method: "PUT", body: file, headers: { "content-type": file.type } },
		);
		return `/api/facilitators/${facilitatorId}/images/${kind}`;
	};
	return (
		<FacilitatorDetailPresentation
			facilitator={facilitator}
			facilitatorId={facilitatorId}
			tab={tab}
			onSave={save}
			onPreview={preview}
			onUpload={upload}
			onTabChange={(next) =>
				history.replaceState(
					null,
					"",
					`/${tenantSlug}/facilitators/${facilitatorId}/${next}`,
				)
			}
		/>
	);
}
