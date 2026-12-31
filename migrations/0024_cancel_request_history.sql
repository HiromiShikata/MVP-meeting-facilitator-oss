ALTER TABLE tenant_contracts ADD COLUMN cancel_resumed_at_iso TEXT;
ALTER TABLE tenant_contracts ADD COLUMN cancel_request_times_json TEXT;
ALTER TABLE tenant_contracts ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
