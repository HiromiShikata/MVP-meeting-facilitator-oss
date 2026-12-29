type Caption = {
	timestamp: string | number;
	speaker: string | null;
	text: string;
	type: string | null;
};
export function MeetingCaptionLinesParse(
	jsonl: string,
): Array<{ spokenAt: string; speaker: string | null; text: string }> {
	const captions: Caption[] = [];
	const visit = (value: unknown) => {
		if (!value || typeof value !== "object") return;
		if (Array.isArray(value)) {
			value.forEach(visit);
			return;
		}
		const row = value as Record<string, unknown>;
		const timestamp =
			typeof row.timestamp === "string" || typeof row.timestamp === "number"
				? row.timestamp
				: typeof row.atMs === "number"
					? row.atMs
					: null;
		if (
			timestamp !== null &&
			typeof row.text === "string" &&
			row.type !== "event"
		)
			captions.push({
				timestamp,
				speaker: typeof row.speaker === "string" ? row.speaker : null,
				text: row.text,
				type: typeof row.type === "string" ? row.type : null,
			});
		Object.values(row).forEach(visit);
	};
	for (const line of jsonl.split(/\r?\n/).filter(Boolean)) {
		try {
			visit(JSON.parse(line));
		} catch {}
	}
	const result: Array<{
		spokenAt: string;
		speaker: string | null;
		text: string;
	}> = [];
	for (const row of captions) {
		const ms =
			typeof row.timestamp === "number"
				? row.timestamp
				: Date.parse(row.timestamp);
		const item = {
			spokenAt: new Date(ms).toISOString(),
			speaker: row.speaker ?? null,
			text: row.text ?? "",
		};
		const twin = result.find(
			(previous) =>
				(previous.text === item.text ||
					item.text.startsWith(previous.text) ||
					previous.text.startsWith(item.text)) &&
				(previous.speaker === item.speaker ||
					previous.speaker === null ||
					item.speaker === null) &&
				Math.abs(Date.parse(item.spokenAt) - Date.parse(previous.spokenAt)) <=
					10000 &&
				true,
		);
		if (twin) {
			const index = result.indexOf(twin);
			if (
				item.text.length > twin.text.length ||
				(twin.speaker === null && item.speaker !== null)
			)
				result[index] = item;
			continue;
		}
		result.push(item);
	}
	return result;
}
