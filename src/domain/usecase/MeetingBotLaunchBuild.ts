import type { Meeting } from "../entity/Meeting";
import type { MeetingFacilitator } from "../entity/MeetingFacilitator";
import type { Tenant } from "../entity/Tenant";
import type { User } from "../entity/User";
import type { MeetingParticipant } from "../entity/MeetingParticipant";
import { FacilitatorLineReadingApply } from "./FacilitatorLineReadingApply";

const emailLocalPartWords = (email: string) =>
	email
		.split("@", 1)[0]
		.split(/[._-]/)
		.filter((word) => word !== "");

const derivedNameFromEmail = (email: string) => {
	const words = emailLocalPartWords(email);
	return words.length >= 2 ? words.join(" ") : "";
};

const normalizedNameParts = (name: string) => {
	const normalized = name.normalize("NFKC").toLocaleLowerCase();
	return {
		compact: normalized.replace(/\s/g, ""),
		words: normalized.split(/\s+/).filter(Boolean),
	};
};

const hasPermutationConcatenation = (words: string[], target: string) => {
	if (words.length > 8) return false;
	const visit = (remainingWords: string[], concatenated: string): boolean => {
		if (concatenated.length > target.length) return false;
		if (remainingWords.length === 0) return concatenated === target;
		for (let index = 0; index < remainingWords.length; index += 1) {
			if (
				visit(
					[
						...remainingWords.slice(0, index),
						...remainingWords.slice(index + 1),
					],
					concatenated + remainingWords[index],
				)
			) {
				return true;
			}
		}
		return false;
	};
	return visit(words, "");
};

const namesMatch = (left: string, right: string) => {
	const leftParts = normalizedNameParts(left);
	const rightParts = normalizedNameParts(right);
	return (
		hasPermutationConcatenation(leftParts.words, rightParts.compact) ||
		hasPermutationConcatenation(rightParts.words, leftParts.compact)
	);
};

const titleHonorificNames = (title: string) => {
	const names: string[] = [];
	const honorificPattern =
		/(?:^|(?<=[\s様さん]))([^\s様さん@]+)\s*(?:様|さん)/g;
	for (const match of title.matchAll(honorificPattern)) {
		names.push(match[1]);
	}
	return names;
};

const titleEndingParenthesisName = (title: string) => {
	const match = title.trim().match(/(?:\(([^()]*)\)|（([^（）]*)）)$/);
	return (match?.[1] ?? match?.[2] ?? "").trim();
};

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
	const externalNames = unique([
		...input.participants
			.filter((participant) => participant.side === "external")
			.flatMap((participant) => [
				participant.name,
				derivedNameFromEmail(participant.email),
			]),
		...(input.participants.some(
			(participant) => participant.side === "external",
		)
			? titleHonorificNames(input.meeting.title)
			: []),
		...(input.participants.some(
			(participant) => participant.side === "external",
		)
			? [titleEndingParenthesisName(input.meeting.title)]
			: []),
	]).filter(
		(name) => !internal.some((internalName) => namesMatch(name, internalName)),
	);
	const closingLine = line("closing");
	const greetingText = [line("selfIntroduction"), line("agendaConfirmation")]
		.filter((x): x is NonNullable<typeof x> => x !== undefined)
		.map((x) => FacilitatorLineReadingApply(x))
		.filter((text) => text.trim() !== "")
		.join("");
	return {
		...(input.accountEmail ? { accountEmail: input.accountEmail } : {}),
		internalSpeakerNames: unique(internal),
		externalSpeakerNames: externalNames,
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
			internalSpeakerNames: unique(internal),
			externalSpeakerNames: externalNames,
		},
	};
}
