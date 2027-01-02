import { useEffect, useState } from "react";

export function useViewportWidthAtMost(maximumWidthPixels: number): boolean {
	const [atMost, setAtMost] = useState(
		() => window.innerWidth <= maximumWidthPixels,
	);
	useEffect(() => {
		const update = () => setAtMost(window.innerWidth <= maximumWidthPixels);
		update();
		window.addEventListener("resize", update);
		return () => window.removeEventListener("resize", update);
	}, [maximumWidthPixels]);
	return atMost;
}
