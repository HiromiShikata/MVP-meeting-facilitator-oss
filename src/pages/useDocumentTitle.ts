import { useEffect } from "react";
import { usePaidSignUpEnabled } from "../components/ui/paidSignUpFlag";

export const useDocumentTitle = (title: string) => {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	useEffect(() => {
		if (!paidSignUpEnabled || title === "") return;
		document.title = title;
	}, [paidSignUpEnabled, title]);
};
