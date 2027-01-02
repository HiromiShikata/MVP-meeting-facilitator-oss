import { useState } from "react";
import { Button } from "./index";

export function CopyValueButton({
	value,
	label,
}: {
	value: string;
	label: string;
}) {
	const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
		"idle",
	);
	return (
		<Button
			type="button"
			aria-label={
				copyState === "copied"
					? `${label} をコピーしました`
					: `${label} をコピー`
			}
			onClick={async () => {
				try {
					await navigator.clipboard.writeText(value);
					setCopyState("copied");
				} catch {
					setCopyState("failed");
				}
			}}
		>
			{copyState === "failed" ? "コピーできませんでした" : "コピー"}
		</Button>
	);
}
