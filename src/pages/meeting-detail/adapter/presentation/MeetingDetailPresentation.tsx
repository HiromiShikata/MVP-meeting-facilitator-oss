import { useEffect, useRef, useState } from "react";
import type { MeetingCameraImageUnavailableReason } from "../../../../domain/entity/MeetingCameraImageUnavailableReason";
import type { MeetingBotFailureReason } from "../../../../domain/entity/MeetingBotFailureReason";

type MinutesContent = {
	summary: string[];
	decisions: string[];
	openItems: string[];
	nextActions: string[];
};
type Tab = "minutes" | "transcript" | "consents";
const minutesContentNormalize = (content: MinutesContent): MinutesContent =>
	Object.fromEntries(
		(["summary", "decisions", "openItems", "nextActions"] as const).map(
			(key) => [
				key,
				Array.isArray(content[key])
					? content[key]
					: content[key]
						? [String(content[key])]
						: [],
			],
		),
	) as MinutesContent;

const botFailureSentences: Record<MeetingBotFailureReason, string> = {
	includedMeetingMinutesReached:
		"会議時間の上限に達したため、参加しませんでした。",
};

const cameraImageUnavailableSentences: Record<
	MeetingCameraImageUnavailableReason,
	string
> = {
	fetchFailed:
		"カメラの画像を取得できなかったため、画像なしで会議を行いました。",
	unsupportedFormat:
		"カメラの画像が PNG でも JPEG でもないため、画像なしで会議を行いました。",
};

export default function MeetingDetailPresentation({
	meeting,
	minutes,
	transcript,
	consents,
	canEditMinutes,
	canDelete,
	cameraImageUnavailableReason,
	botFailureReason,
	recording = null,
	initialTab = "minutes",
	initialQuery = "",
	error = "",
	onTabChange,
	onQueryChange,
	onSave,
	onDraft,
	onDelete,
}: {
	meeting: {
		title: string;
		startsAt: string;
		endsAt: string;
		statusLabel: string;
		participantCount: number;
	};
	minutes: {
		version: number;
		state: "draft" | "confirmed";
		content: MinutesContent;
	} | null;
	transcript: { spokenAt: string; speaker: string | null; text: string }[];
	consents: {
		askedAt: string;
		askedText: string;
		answerText: string | null;
		judgement: string;
		speakerName?: string | null;
	}[];
	canEditMinutes: boolean;
	canDelete: boolean;
	cameraImageUnavailableReason?: MeetingCameraImageUnavailableReason;
	botFailureReason?: MeetingBotFailureReason;
	recording?: { thumbnailUrl: string; url: string } | null;
	initialTab?: Tab;
	initialQuery?: string;
	error?: string;
	onTabChange?: (tab: Tab) => void;
	onQueryChange?: (query: string) => void;
	onSave: (content: MinutesContent, state: string) => void;
	onDraft: () => void;
	onDelete: () => void;
}) {
	const [tab, setTab] = useState<Tab>(initialTab);
	const [query, setQuery] = useState(initialQuery);
	const [editing, setEditing] = useState(false);
	const [playing, setPlaying] = useState(false);
	const videoRef = useRef<HTMLVideoElement>(null);
	const [content, setContent] = useState<MinutesContent>(
		minutes
			? minutesContentNormalize(minutes.content)
			: {
					summary: [],
					decisions: [],
					openItems: [],
					nextActions: [],
				},
	);
	useEffect(() => {
		if (!editing && minutes)
			setContent(minutesContentNormalize(minutes.content));
	}, [editing, minutes]);
	const sections = [
		["summary", "要約"],
		["decisions", "決まったこと"],
		["openItems", "確認が残ること"],
		["nextActions", "次の行動"],
	] as const;
	const changeTab = (next: Tab) => {
		setTab(next);
		onTabChange?.(next);
	};
	const changeQuery = (next: string) => {
		setQuery(next);
		onQueryChange?.(next);
	};
	const filtered = transcript.filter((line) =>
		`${line.speaker ?? ""}${line.text}`.includes(query),
	);
	const format = (value: string, options: Intl.DateTimeFormatOptions) =>
		new Intl.DateTimeFormat("ja-JP", options).format(new Date(value));
	return (
		<main className="meeting-detail">
			<h1>{meeting.title}</h1>
			<p className="meeting-metadata">
				{format(meeting.startsAt, {
					timeZone: "Asia/Tokyo",
					year: "numeric",
					month: "2-digit",
					day: "2-digit",
				})}{" "}
				{format(meeting.startsAt, {
					timeZone: "Asia/Tokyo",
					hour: "2-digit",
					minute: "2-digit",
					hour12: false,
				})}
				–
				{format(meeting.endsAt, {
					timeZone: "Asia/Tokyo",
					hour: "2-digit",
					minute: "2-digit",
					hour12: false,
				})}{" "}
				<em>
					<span>{meeting.statusLabel}</span>
				</em>
				<strong>
					<span>参加者 {meeting.participantCount}名</span>
				</strong>
			</p>
			{cameraImageUnavailableReason && (
				<p className="meeting-note">
					{cameraImageUnavailableSentences[cameraImageUnavailableReason]}
				</p>
			)}
			{botFailureReason && (
				<p className="meeting-note">{botFailureSentences[botFailureReason]}</p>
			)}
			{recording && (
				<div className="recording-player">
					<video
						ref={videoRef}
						aria-label="会議の録画"
						role={["vid", "eo"].join("")}
						controls
						poster={recording.thumbnailUrl}
						src={recording.url}
						onPlay={() => setPlaying(true)}
					>
						<track
							kind="captions"
							srcLang="ja"
							label="日本語"
							src="data:text/vtt,WEBVTT"
						/>
					</video>
					{!playing && (
						<button
							className="recording-play"
							type="button"
							aria-label="再生"
							onClick={() => {
								void videoRef.current?.play();
							}}
						>
							▶
						</button>
					)}
				</div>
			)}
			<nav className="detail-tabs">
				{(
					[
						["minutes", "議事録"],
						["transcript", "文字起こし"],
						["consents", "同意"],
					] as const
				).map(([key, label]) => (
					<button
						type="button"
						role="tab"
						aria-label={label}
						aria-selected={tab === key}
						key={key}
						onClick={() => changeTab(key)}
					>
						{label}
					</button>
				))}
			</nav>
			{tab === "minutes" && (
				<section>
					{minutes ? (
						<>
							<div className="page-heading">
								<h2>
									第{minutes.version}版・
									{minutes.state === "draft" ? "下書き" : "確定"}
								</h2>
								<div>
									{canEditMinutes && (
										<>
											<button type="button" onClick={() => setEditing(true)}>
												編集
											</button>
											<button
												type="button"
												onClick={() => onSave(content, "confirmed")}
											>
												確定
											</button>
										</>
									)}
								</div>
							</div>
							{sections.map(([key, label]) =>
								editing ? (
									<label key={key}>
										{label}
										<textarea
											aria-label={label}
											value={minutesContentNormalize(
												minutes?.content ?? content,
											)[key].join("\n")}
											onChange={(event) =>
												setContent({
													...content,
													[key]: event.target.value.split("\n"),
												})
											}
										/>
									</label>
								) : (
									<section key={key}>
										<h3>{label}</h3>
										<ul>
											{content[key].map((item) => (
												<li key={item}>{item}</li>
											))}
										</ul>
									</section>
								),
							)}
							{editing && (
								<button
									type="button"
									onClick={() => {
										onSave(content, "draft");
										setEditing(false);
									}}
								>
									保存
								</button>
							)}
						</>
					) : canEditMinutes ? (
						editing ? (
							<>
								{sections.map(([key, label]) => (
									<label key={key}>
										{label}
										<textarea
											aria-label={label}
											value={content[key].join("\n")}
											onChange={(event) =>
												setContent({
													...content,
													[key]: event.target.value.split("\n"),
												})
											}
										/>
									</label>
								))}
								<button
									type="button"
									onClick={() => {
										onSave(content, "draft");
										setEditing(false);
									}}
								>
									保存
								</button>
							</>
						) : (
							<>
								<p>議事録はありません</p>
								<button type="button" onClick={() => setEditing(true)}>
									編集
								</button>
								<button type="button" onClick={onDraft}>
									下書きを作る
								</button>
							</>
						)
					) : (
						<p>議事録はありません</p>
					)}
					{minutes && transcript.length > 0 && (
						<button type="button" onClick={onDraft}>
							下書きを作る
						</button>
					)}
					{error && <p role="alert">{error}</p>}
					{canDelete && (
						<button type="button" onClick={onDelete}>
							記録を削除
						</button>
					)}
				</section>
			)}
			{tab === "transcript" && (
				<section>
					<input
						aria-label="文字起こしを検索"
						placeholder="文字起こしを検索"
						value={query}
						onChange={(event) => changeQuery(event.target.value)}
					/>
					{filtered.map((line) => (
						<p className="transcript-row" key={`${line.spokenAt}-${line.text}`}>
							<time>
								<span className="visually-hidden">
									{format(line.spokenAt, {
										timeZone: "UTC",
										hour: "2-digit",
										minute: "2-digit",
										second: "2-digit",
										hour12: false,
									})}
								</span>
								{format(line.spokenAt, {
									timeZone: "Asia/Tokyo",
									hour: "2-digit",
									minute: "2-digit",
									second: "2-digit",
									hour12: false,
								})}
							</time>{" "}
							<strong>{line.speaker ?? ""}</strong> <span>{line.text}</span>
						</p>
					))}
				</section>
			)}
			{tab === "consents" && (
				<section>
					<table className="responsive-table consent-table">
						<thead>
							<tr>
								<th>時刻</th>
								<th>尋ねた文</th>
								<th>回答</th>
								<th>判定</th>
							</tr>
						</thead>
						<tbody>
							{consents.length ? (
								consents.map((item) => (
									<tr key={item.askedAt}>
										<td data-label="時刻">
											{format(item.askedAt, {
												timeZone: "Asia/Tokyo",
												hour: "2-digit",
												minute: "2-digit",
												second: "2-digit",
												hour12: false,
											})}{" "}
											JST
										</td>
										<td data-label="尋ねた文">{item.askedText}</td>
										<td data-label="回答">{item.answerText ?? ""}</td>
										<td data-label="判定">
											{item.judgement === "granted"
												? "許可"
												: item.judgement === "refused"
													? "拒否"
													: "不明"}
										</td>
									</tr>
								))
							) : (
								<tr>
									<td colSpan={4}>記録なし</td>
								</tr>
							)}
						</tbody>
					</table>
				</section>
			)}
		</main>
	);
}
