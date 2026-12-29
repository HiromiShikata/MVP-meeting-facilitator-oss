export const SESSION_CHANGED_EVENT = "facilitator:session-changed";

export const notifySessionChanged = () => {
	window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
};
