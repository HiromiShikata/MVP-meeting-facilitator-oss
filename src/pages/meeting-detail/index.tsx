import { LoadingStatus } from "../../components/ui";
import { useEffect, useState } from "react";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import type { MeetingMinutesContent } from "../../domain/entity/MeetingMinutesRevision";
import type { MeetingTranscriptLine } from "../../domain/entity/MeetingTranscriptLine";
import { MeetingStatusLabelGet } from "../../domain/entity/MeetingStatus";
import type { MeetingCameraImageUnavailableReason } from "../../domain/entity/MeetingCameraImageUnavailableReason";
import type { MeetingBotFailureReason } from "../../domain/entity/MeetingBotFailureReason";
import MeetingDetailPresentation from "./adapter/presentation/MeetingDetailPresentation";
import { useDocumentTitle } from "../useDocumentTitle";

type Detail = {
	meeting: {
		title: string;
		startsAt: string;
		endsAt: string;
		status: string;
		participantCount?: number;
	};
	participants?: unknown[];
	recording: { thumbnailUrl: string; url: string } | null;
	minutes: {
		version: number;
		state: "draft" | "confirmed";
		content: MeetingMinutesContent;
	} | null;
	transcript: MeetingTranscriptLine[];
	consents: {
		askedAt: string;
		askedText: string;
		answerText: string | null;
		judgement: "granted" | "refused" | "unknown";
		speakerName?: string | null;
	}[];
	canEditMinutes: boolean;
	canDelete: boolean;
	cameraImageUnavailableReason?: MeetingCameraImageUnavailableReason;
	botFailureReason?: MeetingBotFailureReason;
};
type Tab = "minutes" | "transcript" | "consents";

export default function MeetingDetailPage({
	tenantSlug,
	meetingId,
	tab,
}: {
	tenantSlug: string;
	meetingId: string;
	tab: Tab;
}) {
	const [detail, setDetail] = useState<Detail | null>(null);
	const [error, setError] = useState("");
	useDocumentTitle(detail?.meeting.title ?? "会議詳細");
	useEffect(() => {
		void facilitatorApiClient<Detail>(`/meetings/${meetingId}`).then(setDetail);
	}, [meetingId]);
	if (!detail) return <LoadingStatus />;
	const save = async (content: MeetingMinutesContent, state: string) => {
		await facilitatorApiClient(`/meetings/${meetingId}/minutes`, {
			method: "PUT",
			body: JSON.stringify({ content, state }),
		});
	};
	const draft = async () => {
		try {
			const response = await facilitatorApiClient<{
				minutes: NonNullable<Detail["minutes"]>;
			}>(`/meetings/${meetingId}/minutes/draft`, { method: "POST" });
			setDetail({ ...detail, minutes: response.minutes });
			setError("");
		} catch {
			setError("議事録の作成に失敗しました");
		}
	};
	const remove = async () => {
		if (!confirm("記録を削除しますか？")) return;
		await facilitatorApiClient(`/meetings/${meetingId}/records`, {
			method: "DELETE",
		});
		setDetail({ ...detail, recording: null, minutes: null, transcript: [] });
	};
	const replaceUrl = (next: Tab, query = "") =>
		history.replaceState(
			null,
			"",
			`/${tenantSlug}/meetings/${meetingId}/${next}${next === "transcript" && query ? `?q=${encodeURIComponent(query)}` : ""}`,
		);
	return (
		<MeetingDetailPresentation
			cameraImageUnavailableReason={detail.cameraImageUnavailableReason}
			botFailureReason={detail.botFailureReason}
			meeting={{
				title: detail.meeting.title,
				startsAt: detail.meeting.startsAt,
				endsAt: detail.meeting.endsAt,
				statusLabel: MeetingStatusLabelGet(detail.meeting.status as never),
				participantCount:
					detail.participants?.length ?? detail.meeting.participantCount ?? 0,
			}}
			minutes={detail.minutes}
			transcript={detail.transcript}
			consents={detail.consents}
			canEditMinutes={detail.canEditMinutes}
			canDelete={detail.canDelete}
			recording={detail.recording}
			initialTab={tab}
			initialQuery={new URLSearchParams(location.search).get("q") ?? ""}
			error={error}
			onTabChange={(next) => replaceUrl(next)}
			onQueryChange={(query) => replaceUrl("transcript", query)}
			onSave={(content, state) => void save(content, state)}
			onDraft={() => void draft()}
			onDelete={() => void remove()}
		/>
	);
}
