CREATE TABLE tenant_checkout_sessions (tenant_id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, attempt_id TEXT NOT NULL, stripe_session_id TEXT, started_at_iso TEXT NOT NULL);
