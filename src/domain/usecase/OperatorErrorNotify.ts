import type { MailSender } from "./adapter-interface/MailSender";
import type { OperatorErrorStateRepository } from "./adapter-interface/repository/OperatorErrorStateRepository";

type OperatorErrorDeps = {
	mailSender: MailSender;
	operatorEmail: string;
	states: OperatorErrorStateRepository;
};

const utcDate = (iso: string) => new Date(iso).toISOString().slice(0, 10);

export async function OperatorErrorNotify(
	deps: OperatorErrorDeps,
	input: {
		method: string;
		routePath: string;
		error: unknown;
		occurredAtIso: string;
		detail?: string;
	},
): Promise<void> {
	const errorName =
		input.error instanceof Error ? input.error.name : "NonError";
	const kind = `${input.method} ${input.routePath} ${errorName}`;
	const { isFirstOfKind } = await deps.states.recordOccurrence({
		kind,
		occurredAtIso: input.occurredAtIso,
		utcDate: utcDate(input.occurredAtIso),
	});
	if (isFirstOfKind)
		await deps.mailSender.send({
			to: deps.operatorEmail,
			subject: `[facilitator] 想定外のエラー: ${errorName}`,
			text: [
				`種類: ${kind}`,
				`初めて発生した日時（UTC）: ${input.occurredAtIso}`,
				...(input.detail === undefined ? [] : [`内容: ${input.detail}`]),
				"以降の同じ種類のエラーは、1日ごとに集計して送ります。",
			].join("\n"),
		});
}

export async function OperatorErrorDailySummaryFlush(
	deps: OperatorErrorDeps,
	input: { nowIso: string },
): Promise<{ sentKinds: string[] }> {
	const today = utcDate(input.nowIso);
	const sentKinds: string[] = [];
	const failures: unknown[] = [];
	for (const kind of await deps.states.listKinds()) {
		try {
			const past = await deps.states.listCountsBefore(kind, today);
			if (past.length === 0) continue;
			await deps.mailSender.send({
				to: deps.operatorEmail,
				subject: `[facilitator] 1日の集計: ${kind}`,
				text: past
					.map(({ utcDate, count }) => `${utcDate}（UTC）: ${count} 件`)
					.join("\n"),
			});
			for (const { utcDate, count } of past)
				await deps.states.subtractCount(kind, utcDate, count);
			sentKinds.push(kind);
		} catch (error) {
			failures.push(error);
		}
	}
	if (failures.length > 0)
		throw new AggregateError(
			failures,
			`operator error summary failed: ${failures.length} error(s)`,
		);
	return { sentKinds };
}

export async function OperatorScheduledPartFailureNotify(
	deps: Pick<OperatorErrorDeps, "mailSender" | "operatorEmail">,
	input: { partName: string; error: unknown },
): Promise<void> {
	const errorName =
		input.error instanceof Error ? input.error.name : "NonError";
	await deps.mailSender.send({
		to: deps.operatorEmail,
		subject: `[facilitator] 定期処理が失敗: ${input.partName}`,
		text: [
			`処理: ${input.partName}`,
			`エラーの種類: ${errorName}`,
			"未完了の分は次の定期実行で再度処理されます。",
		].join("\n"),
	});
}
