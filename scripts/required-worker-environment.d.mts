export declare const alwaysRequiredEnvironmentNames: readonly string[];
export declare const paidSignUpRequiredEnvironmentNames: readonly string[];
export declare const requiredDeployVariableNames: readonly string[];
export declare const optionalDeployVariableNames: readonly string[];
export declare const paidSignUpSwitchName: string;
export declare function requiredDeploySecretNames(
	paidSignUpEnabled: boolean,
): string[];
export declare function missingRequiredEnvironmentNames(input: {
	registeredNames: readonly string[];
	paidSignUpEnabled: boolean;
}): string[];
