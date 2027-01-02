import { createContext, useContext } from "react";

export type AuthConfig = {
	googleLogin: boolean;
	paidSignUpEnabled: boolean;
	paidSignUpInvited?: boolean;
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

export function usePaidSignUpInvited(): boolean {
	return useContext(AuthConfigContext)?.paidSignUpInvited === true;
}

const rememberedKey = "facilitator-paid-sign-up-enabled";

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
		return;
	}
}
