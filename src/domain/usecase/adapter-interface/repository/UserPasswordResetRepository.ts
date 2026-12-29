import type { UserPasswordReset } from "../../../entity/UserPasswordReset";

export interface UserPasswordResetRepository {
	save(reset: UserPasswordReset): Promise<void>;
	findByUserId(userId: string): Promise<UserPasswordReset | null>;
}
