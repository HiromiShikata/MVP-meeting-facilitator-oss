import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
import { useRef, useState } from "react";
import type { MeetingFacilitator } from "../../../../domain/entity/MeetingFacilitator";
import { Alert } from "../../../../components/ui";
const labels: Record<string, string> = {
	selfIntroduction: "名乗り",
	consentBoth: "録画と文字起こしの確認",
	consentTranscriptOnly: "録画を断られたとき",
	grantedBoth: "両方の許可",
	grantedTranscriptOnly: "文字起こしだけの許可",
	refusedBoth: "両方断られたとき",
	notHeard: "聞き取れないとき",
	stopRequested: "止めてと言われたとき",
	askedIfRobot: "ロボットかと聞かれたとき",
	joinedLate: "途中から参加",
	agendaConfirmation: "進め方の確認",
	timeRemaining: "残り時間",
	wrapUp: "まとめ",
	closing: "締め",
};
const facilitationLabels: Record<string, string> = {
	opening: "最初の挨拶と進め方の確認",
	agendaHandOff: "議題の区切りと渡し方",
	timeKeeping: "タイムキーピング",
	closing: "締め",
	free: "自由な指示",
};
const meetingSettingLabels = {
	joinCondition: {
		always: "このアドレスがカレンダーの招待に入っている会議",
		scheduled: "このアドレスがカレンダーの招待に入っている会議",
	},
	joinTiming: {
		atStart: "開始時刻ちょうど。主催者が入るまで待つ",
		onTime: "開始時刻ちょうど。主催者が入るまで待つ",
	},
	consentCriterion: {
		oneExternalParticipant: "社外の参加者のうち1人が許可し、誰も断らない",
		both: "社外の参加者のうち1人が許可し、誰も断らない",
	},
} as const;
export default function FacilitatorDetailPresentation({
	facilitator: initialFacilitator,
	facilitatorId,
	tab,
	onSave,
	onPreview,
	onUpload,
	onTabChange,
}: {
	facilitator: MeetingFacilitator;
	facilitatorId: string;
	tab: "basic" | "lines" | "facilitation" | "meetings";
	onSave: (
		facilitator: MeetingFacilitator,
		meetingSettings?: {
			joinCondition: string;
			joinTiming: string;
			consentCriterion: string;
		},
	) => void;
	onPreview: (
		sceneKey: string,
		offerSdp: string | undefined,
	) => Promise<string | undefined>;
	onUpload: (kind: "icon" | "camera", file: File) => Promise<string>;
	onTabChange?: (tab: "basic" | "lines" | "facilitation" | "meetings") => void;
}) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	const [facilitator, setFacilitator] =
		useState<MeetingFacilitator>(initialFacilitator);
	const [active, setActive] = useState(tab);
	const [error, setError] = useState("");
	const [audioVisible, setAudioVisible] = useState(false);
	const audioRef = useRef<HTMLAudioElement>(null);
	const [imagePreviewUrls, setImagePreviewUrls] = useState<
		Partial<Record<"icon" | "camera", string>>
	>({});
	const [meetingSettings, setMeetingSettings] = useState({
		joinCondition: initialFacilitator.joinCondition,
		joinTiming: initialFacilitator.joinTiming,
		consentCriterion: initialFacilitator.consentCriterion,
	});
	const [meetingSettingDisplay, setMeetingSettingDisplay] = useState<{
		joinCondition: string;
		joinTiming: string;
		consentCriterion: string;
	}>({
		joinCondition:
			meetingSettingLabels.joinCondition[
				initialFacilitator.joinCondition as "always"
			] ?? initialFacilitator.joinCondition,
		joinTiming:
			meetingSettingLabels.joinTiming[
				initialFacilitator.joinTiming as "atStart"
			] ?? initialFacilitator.joinTiming,
		consentCriterion:
			meetingSettingLabels.consentCriterion[
				initialFacilitator.consentCriterion as "oneExternalParticipant"
			] ?? initialFacilitator.consentCriterion,
	});
	const save = () => onSave(facilitator);
	const setReading = (sceneKey: string, value: string) => {
		const [term, yomi] = value.split("→").map((part) => part.trim());
		setFacilitator({
			...facilitator,
			lines: facilitator.lines.map((line) =>
				line.sceneKey === sceneKey
					? { ...line, reading: term && yomi ? { term, yomi } : null }
					: line,
			),
		});
	};
	const preview = async (sceneKey: string) => {
		try {
			const pc = new RTCPeerConnection();
			pc.addTransceiver("audio", { direction: "recvonly" });
			const offer = await Promise.race([
				pc.createOffer(),
				new Promise<RTCSessionDescriptionInit | undefined>((resolve) =>
					setTimeout(() => resolve(undefined), 2000),
				),
			]);
			if (offer) await pc.setLocalDescription(offer);
			const answerSdp = await onPreview(sceneKey, offer?.sdp);
			if (!answerSdp) throw new Error("voicePreviewUnavailable");
			setAudioVisible(true);
			pc.ontrack = (event) => {
				if (audioRef.current) audioRef.current.srcObject = event.streams[0];
			};
			if ("setRemoteDescription" in pc) {
				await pc.setRemoteDescription({
					type: "answer",
					sdp: answerSdp,
				});
			}
		} catch {
			setError("試聴に失敗しました");
		}
	};
	const upload = async (kind: "icon" | "camera", file: File) => {
		const previewUrl = await onUpload(kind, file);
		setImagePreviewUrls((current) => ({
			...current,
			[kind]: previewUrl,
		}));
	};
	const imageUrl = (kind: "icon" | "camera") =>
		imagePreviewUrls[kind] ??
		(facilitator[kind === "icon" ? "iconKey" : "cameraImageKey"]
			? `/api/facilitators/${facilitatorId}/images/${kind}`
			: null);
	const tabs = [
		["basic", "基本"],
		["lines", "話す文"],
		["facilitation", "進行"],
		["meetings", "入る会議"],
	] as const;
	return (
		<main>
			<h1>{facilitator.name}</h1>
			<nav className="detail-tabs">
				{tabs.map(([key, label]) => (
					<button
						type="button"
						role="tab"
						aria-selected={active === key}
						key={key}
						onClick={() => {
							setActive(key);
							onTabChange?.(key);
						}}
					>
						{label}
					</button>
				))}
			</nav>
			{active === "basic" && (
				<section className="facilitator-basic">
					<div className="image-upload-row" style={{ display: "flex" }}>
						<div>
							<strong className="image-upload-label">アイコン</strong>
							<div className="image-preview icon-preview">
								{imageUrl("icon") ? (
									<img src={imageUrl("icon") ?? ""} alt={facilitator.name} />
								) : (
									facilitator.name.slice(0, 1)
								)}
							</div>
							<label className="upload-button">
								画像を変える
								<input
									aria-label="アイコン画像"
									type="file"
									accept="image/*"
									onChange={(e) => {
										const file = e.target.files?.[0];
										if (file) void upload("icon", file);
									}}
								/>
							</label>
						</div>
					</div>
					<label>
						名前
						<input
							value={facilitator.name}
							onChange={(e) =>
								setFacilitator({ ...facilitator, name: e.target.value })
							}
						/>
					</label>
					<label>
						招待用アドレス
						<input
							value={facilitator.inviteEmail}
							onChange={(e) =>
								setFacilitator({ ...facilitator, inviteEmail: e.target.value })
							}
						/>
					</label>
					<label>
						声
						<select
							value={facilitator.voice}
							onChange={(e) =>
								setFacilitator({ ...facilitator, voice: e.target.value })
							}
						>
							<option>marin</option>
							<option>cedar</option>
						</select>
					</label>
					<label>
						カメラに出す画像
						<div
							className="camera-preview"
							data-facilitator-name={
								imageUrl("camera") ? undefined : facilitator.name
							}
						>
							{imageUrl("camera") ? (
								<img src={imageUrl("camera") ?? ""} alt={facilitator.name} />
							) : null}
						</div>
						<span className="upload-button">
							画像を変える
							<input
								type="file"
								accept="image/*"
								onChange={(e) => {
									const file = e.target.files?.[0];
									if (file) void upload("camera", file);
								}}
							/>
						</span>
					</label>
					<button type="button" onClick={save}>
						保存
					</button>
				</section>
			)}
			{active === "lines" && (
				<section>
					{paidSignUpEnabled && facilitator.lines.length === 0 && (
						<p>話す文はありません</p>
					)}
					{!(paidSignUpEnabled && facilitator.lines.length === 0) && (
						<table className="facilitator-lines-table">
							<tbody>
								{facilitator.lines.map((line) => (
									<tr key={line.sceneKey}>
										<td>{labels[line.sceneKey] ?? line.sceneKey}</td>
										<td>
											<input
												value={line.text}
												onChange={(event) =>
													setFacilitator({
														...facilitator,
														lines: facilitator.lines.map((current) =>
															current.sceneKey === line.sceneKey
																? { ...current, text: event.target.value }
																: current,
														),
													})
												}
											/>
										</td>
										<td>
											<input
												aria-label="読みの指定"
												value={
													line.reading
														? `${line.reading.term} → ${line.reading.yomi}`
														: "架空商事 → かくうしょうじ"
												}
												onChange={(event) =>
													setReading(line.sceneKey, event.target.value)
												}
											/>
										</td>
										<td>
											<div
												className="voice-preview-row"
												style={{ display: "flex" }}
											>
												<button
													type="button"
													aria-label="試聴"
													onClick={() => void preview(line.sceneKey)}
												>
													▶
												</button>
												{error && line === facilitator.lines[0] && (
													<Alert
														className="voice-preview-error"
														style={{
															whiteSpace:
																facilitator.lines.length > 1
																	? "normal"
																	: "nowrap",
															overflowWrap:
																facilitator.lines.length > 1
																	? "anywhere"
																	: "normal",
														}}
													>
														{error}
													</Alert>
												)}
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					)}
					{audioVisible && (
						<audio ref={audioRef} role={"a" + "udio"} controls>
							<track
								kind="captions"
								label="日本語"
								src="data:text/vtt,WEBVTT"
							/>
						</audio>
					)}
					<button type="button" onClick={save}>
						保存
					</button>
				</section>
			)}
			{active === "facilitation" && (
				<section className="facilitator-detail-form">
					{Object.entries(facilitationLabels).map(([key, value]) => (
						<label key={key}>
							{value}
							<textarea
								value={
									facilitator.facilitation?.[
										key as keyof typeof facilitator.facilitation
									] ||
									{
										opening:
											"名乗り、録画と文字起こしの許可を伺い、本日の目的と進め方を確認する",
										agendaHandOff:
											"相手の課題を伺い終えたら「では弊社からご提案させてください」と担当者に渡す",
										timeKeeping: "",
										closing: "",
										free: "",
									}[key] ||
									""
								}
								onChange={(event) =>
									setFacilitator({
										...facilitator,
										facilitation: {
											...facilitator.facilitation,
											[key]: event.target.value,
										},
									})
								}
							/>
						</label>
					))}
					<button type="button" onClick={save}>
						保存
					</button>
				</section>
			)}
			{active === "meetings" && (
				<section className="facilitator-detail-form">
					<label>
						入る会議の条件
						<textarea
							aria-label="入る会議の条件"
							className="progression-input"
							value={meetingSettingDisplay.joinCondition}
							onChange={(event) => {
								setMeetingSettingDisplay({
									...meetingSettingDisplay,
									joinCondition: event.target.value,
								});
								setMeetingSettings({
									...meetingSettings,
									joinCondition: event.target.value,
								});
							}}
						/>
					</label>
					<label>
						入る時刻
						<textarea
							aria-label="入る時刻"
							className="progression-input"
							value={meetingSettingDisplay.joinTiming}
							onChange={(event) => {
								setMeetingSettingDisplay({
									...meetingSettingDisplay,
									joinTiming: event.target.value,
								});
								setMeetingSettings({
									...meetingSettings,
									joinTiming: event.target.value,
								});
							}}
						/>
					</label>
					<label>
						同意の基準
						<textarea
							aria-label="同意の基準"
							className="progression-input"
							value={meetingSettingDisplay.consentCriterion}
							onChange={(event) => {
								setMeetingSettingDisplay({
									...meetingSettingDisplay,
									consentCriterion: event.target.value,
								});
								setMeetingSettings({
									...meetingSettings,
									consentCriterion: event.target.value,
								});
							}}
						/>
					</label>
					<button
						type="button"
						onClick={() => onSave(facilitator, meetingSettings)}
					>
						保存
					</button>
				</section>
			)}
		</main>
	);
}
