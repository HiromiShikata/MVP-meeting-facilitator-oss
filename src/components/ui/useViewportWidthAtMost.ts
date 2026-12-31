import { useEffect, useState } from "react";

export function useViewportWidthAtMost(
	maximumWidthPixels: number,
	followsResize: boolean,
): boolean {
	const [atMost, setAtMost] = useState(
		() => window.innerWidth <= maximumWidthPixels,
	);
	useEffect(() => {
		if (!followsResize) return;
		const update = () => setAtMost(window.innerWidth <= maximumWidthPixels);
		update();
		window.addEventListener("resize", update);
		return () => window.removeEventListener("resize", update);
	}, [maximumWidthPixels, followsResize]);
	return atMost;
}
