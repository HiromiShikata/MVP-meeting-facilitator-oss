const TOKYO = "Asia/Tokyo";

const partsOf = (iso: string) => {
	const parts = new Intl.DateTimeFormat("ja-JP", {
		timeZone: TOKYO,
		year: "numeric",
		month: "numeric",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).formatToParts(new Date(iso));
	const value = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((part) => part.type === type)?.value ?? "";
	return {
		year: value("year"),
		month: value("month"),
		day: value("day"),
		hour: value("hour"),
		minute: value("minute"),
	};
};

export const formatJapaneseDate = (iso: string) => {
	const { year, month, day } = partsOf(iso);
	return `${year}年${month}月${day}日`;
};

export const formatJapaneseDateTime = (iso: string) => {
	const { hour, minute } = partsOf(iso);
	return `${formatJapaneseDate(iso)} ${hour}:${minute}`;
};

export const formatSlashDate = (iso: string) => {
	const { year, month, day } = partsOf(iso);
	return `${year}/${month.padStart(2, "0")}/${day.padStart(2, "0")}`;
};

export const formatSlashDateTime = (iso: string) => {
	const { hour, minute } = partsOf(iso);
	return `${formatSlashDate(iso)} ${hour}:${minute}`;
};
