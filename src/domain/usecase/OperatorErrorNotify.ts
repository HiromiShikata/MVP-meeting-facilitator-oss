import type { MailSender } from "./adapter-interface/MailSender";
import type { OperatorErrorStateRepository } from "./adapter-interface/repository/OperatorErrorStateRepository";

type OperatorErrorDeps = {
	mailSender: MailSender;
	operatorEmail: string;
	states: OperatorErrorStateRepository;
};

const utcDate = (iso: string) => new Date(iso).toISOString().slice(0, 10);

const sensitiveValuePattern =
	/((?:["']?)(?:password|passphrase|session(?:[-_ ]?(?:id|token))?|verification(?:[-_ ]?(?:token|code))?|token|totp(?:[-_ ]?(?:key|secret))?|code(?=\s*=\s*)|api[-_ ]?key|secret|signature|authorization|cookie|body|query|request[-_ ]?body)(?:["']?\s*[:=]\s*))(?:(?:"[^"]*")|(?:'[^']*')|[^\s,;}&]+)/gi;
const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const urlQueryPattern = /([?&][^=&#\s]+)=([^&#\s]*)/g;
const authorizationPattern =
	/((?:authorization|cookie|stripe[-_ ]signature)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi;
const bearerPattern = /\bBearer\s+[^\s,;]+/gi;
const providerSecretPattern =
	/\b(?:sk_(?:live|test)_[A-Za-z0-9_]+|rk_(?:live|test)_[A-Za-z0-9_]+|whsec_[A-Za-z0-9_]+|re_[A-Za-z0-9_]+|sk-(?:proj-)?[A-Za-z0-9_-]+|ya29\.[A-Za-z0-9._-]+|GOCSPX-[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/g;

const safeText = (value: string) =>
	value
		.replace(sensitiveValuePattern, "$1[REDACTED]")
		.replace(authorizationPattern, "$1[REDACTED]")
		.replace(bearerPattern, "Bearer [REDACTED]")
		.replace(providerSecretPattern, "[REDACTED]")
		.replace(emailPattern, "[REDACTED]")
		.replace(urlQueryPattern, "$1=[REDACTED]");

type ErrorDetails = {
	name: string;
	message: string;
	stack: string | null;
	cause: unknown;
};

const errorDetailsOf = (error: unknown): ErrorDetails => {
	if (!(error instanceof Error))
		return { name: "NonError", message: "NonError", stack: null, cause: null };
	return {
		name: error.name,
		message: error.message,
		stack: error.stack ?? null,
		cause: error.cause,
	};
};

const diagnosticTextOf = (error: unknown) => {
	const lines: string[] = [];
	const seen = new Set<unknown>();
	let current: unknown = error;
	let depth = 0;
	while (current instanceof Error && !seen.has(current) && depth < 5) {
		seen.add(current);
		const details = errorDetailsOf(current);
		lines.push(`エラーの種類: ${safeText(details.name)}`);
		lines.push(`エラーメッセージ: ${safeText(details.message)}`);
		if (details.stack !== null) {
			const frames = details.stack.split("\n").slice(1, 6);
			if (frames.length > 0)
				lines.push(`スタックフレーム: ${frames.map(safeText).join(" | ")}`);
		}
		current = details.cause;
		if (current instanceof Error) lines.push("原因:");
		depth += 1;
	}
	if (lines.length === 0) lines.push("エラーの種類: NonError");
	return lines;
};

export async function OperatorErrorNotify(
	deps: OperatorErrorDeps,
	input: {
		method: string;
		routePath: string;
		status?: number;
		error: unknown;
		occurredAtIso: string;
		detail?: string;
		stripeEvent?: { type: string; id: string };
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
				`発生日時（UTC）: ${input.occurredAtIso}`,
				`メソッド: ${safeText(input.method)}`,
				`ルートパターン: ${safeText(input.routePath)}`,
				`ステータス: ${input.status ?? 500}`,
				`種類: ${safeText(kind)}`,
				...diagnosticTextOf(input.error),
				...(input.detail === undefined
					? []
					: [`詳細: ${safeText(input.detail)}`]),
				...(input.stripeEvent === undefined
					? []
					: [
							`Stripe イベント種別: ${safeText(input.stripeEvent.type)}`,
							`Stripe イベント ID: ${safeText(input.stripeEvent.id)}`,
						]),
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
