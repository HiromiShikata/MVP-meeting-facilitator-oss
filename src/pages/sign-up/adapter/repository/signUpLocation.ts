export function moveSignUpLocation(path: string) {
	history.pushState(null, "", path);
	window.dispatchEvent(new PopStateEvent("popstate"));
}

export function replaceSignUpLocation(path: string) {
	history.replaceState(null, "", path);
	window.dispatchEvent(new PopStateEvent("popstate"));
}
