CREATE TABLE user_two_factor_disable_attempts (user_id TEXT PRIMARY KEY, failed_attempts INTEGER NOT NULL, locked_until_iso TEXT);
