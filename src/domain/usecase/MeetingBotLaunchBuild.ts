import type { Meeting } from "../entity/Meeting";
import type { MeetingFacilitator } from "../entity/MeetingFacilitator";
import type { Tenant } from "../entity/Tenant";
import type { User } from "../entity/User";
import type { MeetingParticipant } from "../entity/MeetingParticipant";
import { FacilitatorLineReadingApply } from "./FacilitatorLineReadingApply";
export function MeetingBotLaunchBuild(input: {
	account: string;
	accountEmail?: string;
	meeting: Meeting;
	facilitator: MeetingFacilitator;
	tenant: Tenant;
	users: User[];
	participants: MeetingParticipant[];
}) {
	const f = input.facilitator;
	const line = (key: MeetingFacilitator["lines"][number]["sceneKey"]) =>
		f.lines.find((l) => l.sceneKey === key);
	const voiceAgenda = [
		f.facilitation.opening,
		f.facilitation.agendaHandOff,
		f.facilitation.timeKeeping,
		f.facilitation.closing,
		f.facilitation.free,
	]
		.filter(Boolean)
		.join("\n");
	const internalParticipants = input.participants.filter(
		(p) => p.side === "internal",
	);
	const emailLocalPartWords = (email: string) =>
		email
			.split("@", 1)[0]
			.split(/[._-]/)
			.filter((word) => word !== "");
	const derivedInternalNames = [
		...input.users.map((user) => user.email),
		...internalParticipants.map((participant) => participant.email),
	]
		.map(emailLocalPartWords)
		.filter((words) => words.length >= 2)
		.map((words) => words.join(" "));
	const existingInternalNames = [
		"あなた",
		f.name,
		...input.users.map((u) => u.name),
		...internalParticipants.map((p) => p.name),
	];
	const internal = [...existingInternalNames, ...derivedInternalNames];
	const unique = (v: string[]) => [
		...new Set(v.filter((name) => name.trim() !== "" && !name.includes("@"))),
	];
	const internalGuestNames = internalParticipants
		.filter(
			(participant) =>
				participant.email.toLowerCase() !== input.accountEmail?.toLowerCase(),
		)
		.map((participant) => {
			const matchingUser = input.users.find(
				(user) => user.email.toLowerCase() === participant.email.toLowerCase(),
			);
			const derivedNameWords = emailLocalPartWords(participant.email);
			return unique([
				matchingUser?.name ?? "",
				participant.name,
				...(derivedNameWords.length >= 2 ? [derivedNameWords.join(" ")] : []),
			]);
		});
	const closingLine = line("closing");
	const greetingText = [line("selfIntroduction"), line("agendaConfirmation")]
		.filter((x): x is NonNullable<typeof x> => x !== undefined)
		.map((x) => FacilitatorLineReadingApply(x))
		.filter((text) => text.trim() !== "")
		.join("");
	return {
		...(input.accountEmail ? { accountEmail: input.accountEmail } : {}),
		internalSpeakerNames: unique(internal),
		externalSpeakerNames: unique(
			input.participants
				.filter((p) => p.side === "external" && p.name)
				.map((p) => p.name)
				.filter((name) => !name.includes("@"))
				.filter((n) => !existingInternalNames.includes(n)),
		),
		meetUrl: input.meeting.meetUrl,
		account: input.account,
		hardStopAt: new Date(
			Date.parse(input.meeting.endsAt) + 1800000,
		).toISOString(),
		voiceAgenda,
		facilitatorConfig: {
			voice: f.voice,
			cameraImageKey: f.cameraImageKey,
			iconKey: f.iconKey,
			lines: f.lines.map((value) => ({
				sceneKey: value.sceneKey,
				text: FacilitatorLineReadingApply(value),
				reading: value.reading,
			})),
			joinTiming: f.joinTiming,
			consentCriterion: f.consentCriterion,
			facilitatorName: f.name,
			companyName: input.tenant.companyName,
			meetingStartAt: input.meeting.startsAt,
			meetingEndAt: input.meeting.endsAt,
			...(greetingText ? { greetingText } : {}),
			...(closingLine && FacilitatorLineReadingApply(closingLine).trim() !== ""
				? { closingText: FacilitatorLineReadingApply(closingLine) }
				: {}),
			agenda: [],
			timeAnnouncementMinutesBeforeEnd: [10, 5],
			botSpeakerName: "あなた",
			externalGuestCount: input.participants.filter(
				(participant) => participant.side === "external",
			).length,
			internalGuestNames,
			internalSpeakerNames: unique(internal),
			externalSpeakerNames: unique(
				input.participants
					.filter((p) => p.side === "external" && p.name)
					.map((p) => p.name)
					.filter((name) => !name.includes("@"))
					.filter((n) => !existingInternalNames.includes(n)),
			),
		},
	};
}
