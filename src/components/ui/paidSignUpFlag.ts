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
