import type { UserLoginChallenge } from "../../../entity/UserLoginChallenge";

export interface UserLoginChallengeRepository {
	save(challenge: UserLoginChallenge): Promise<void>;
	findByTokenHash(tokenHash: string): Promise<UserLoginChallenge | null>;
}
