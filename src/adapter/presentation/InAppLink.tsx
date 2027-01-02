import type { ReactNode } from "react";
import "./InAppLink.css";

export default function InAppLink({
	href,
	children,
}: {
	href: string;
	children: ReactNode;
}) {
	return (
		<a
			className="in-app-button-link"
			href={href}
			onClick={(event) => {
				if (
					event.button !== 0 ||
					event.metaKey ||
					event.ctrlKey ||
					event.shiftKey ||
					event.altKey
				)
					return;
				event.preventDefault();
				history.pushState(null, "", href);
				window.dispatchEvent(new PopStateEvent("popstate"));
			}}
		>
			{children}
		</a>
	);
}
