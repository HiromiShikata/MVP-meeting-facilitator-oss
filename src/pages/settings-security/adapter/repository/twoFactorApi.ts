import { facilitatorApiClient } from "../../../../adapter/repository/http/facilitatorApiClient";

export type TwoFactorStatus = {
	enabled: boolean;
	backupCodesRemaining: number;
};

export const getTwoFactorStatus = () =>
	facilitatorApiClient<TwoFactorStatus>("/me/two-factor");

export const setupTwoFactor = () =>
	facilitatorApiClient<{ otpAuthUri: string }>("/me/two-factor/setup", {
		method: "POST",
	});

export const enableTwoFactor = (code: string) =>
	facilitatorApiClient<{ backupCodes: string[] }>("/me/two-factor/enable", {
		method: "POST",
		body: JSON.stringify({ code }),
	});

export const disableTwoFactor = (input: { password: string; code: string }) =>
	facilitatorApiClient<{ ok: true }>("/me/two-factor/disable", {
		method: "POST",
		body: JSON.stringify(input),
	});
