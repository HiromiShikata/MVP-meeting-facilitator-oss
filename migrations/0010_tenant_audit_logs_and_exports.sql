CREATE TABLE tenant_audit_logs (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, user_id TEXT NOT NULL, action TEXT NOT NULL, target_type TEXT NOT NULL, target_id TEXT, occurred_at_iso TEXT NOT NULL, client_ip TEXT);
CREATE INDEX tenant_audit_logs_by_tenant_time ON tenant_audit_logs (tenant_id, occurred_at_iso, id);
CREATE TABLE tenant_data_exports (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, requested_by_user_id TEXT NOT NULL, status TEXT NOT NULL, object_key TEXT, requested_at_iso TEXT NOT NULL, expires_at_iso TEXT);
CREATE TABLE operator_error_kinds (kind TEXT PRIMARY KEY, first_occurred_at_iso TEXT NOT NULL);
CREATE TABLE operator_error_daily_counts (kind TEXT NOT NULL, utc_date TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (kind, utc_date));
