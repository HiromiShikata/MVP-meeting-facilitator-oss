import {
	PAID_SERVICE_PERMISSION_KEYS,
	PERMISSION_KEYS,
	PERMISSION_LABELS,
	type PermissionKey,
} from "../../../domain/entity/Permission";

export type RolePermissionOption = { key: PermissionKey; label: string };

export function rolePermissionOptions(
	paidSignUpEnabled: boolean,
): RolePermissionOption[] {
	return PERMISSION_KEYS.filter(
		(key) =>
			paidSignUpEnabled ||
			!(PAID_SERVICE_PERMISSION_KEYS as readonly PermissionKey[]).includes(key),
	).map((key) => ({ key, label: PERMISSION_LABELS[key] }));
}
