import { createContext, useContext } from "react";

export type AuthConfig = {
	googleLogin: boolean;
	paidSignUpEnabled: boolean;
};

export const paidSignUpOnAuthConfig: AuthConfig = {
	googleLogin: false,
	paidSignUpEnabled: true,
};

export const AuthConfigContext = createContext<AuthConfig | null>(null);

export function useAuthConfig(): AuthConfig | null {
	return useContext(AuthConfigContext);
}

export function usePaidSignUpEnabled(): boolean {
	return useContext(AuthConfigContext)?.paidSignUpEnabled === true;
}

const rememberedKey = "facilitator-paid-sign-up-enabled";

// The flag is only known after the first session response (or sign-in) in a browser.
// The value is kept so that the next loads of signed-in pages show the same loading frame.
// With the flag off nothing is written; a value left by an earlier "on" response is removed.
export function rememberedPaidSignUpEnabled(): boolean {
	try {
		return globalThis.localStorage?.getItem(rememberedKey) === "on";
	} catch {
		return false;
	}
}

export function rememberPaidSignUpEnabled(enabled: boolean): void {
	try {
		const storage = globalThis.localStorage;
		if (!storage) return;
		if (enabled) storage.setItem(rememberedKey, "on");
		else if (storage.getItem(rememberedKey) !== null)
			storage.removeItem(rememberedKey);
	} catch {
		// Storage can be unavailable (private mode, quota); the page then loads as before.
	}
}
