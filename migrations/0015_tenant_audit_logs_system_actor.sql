CREATE TABLE tenant_audit_logs_next (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, user_id TEXT, action TEXT NOT NULL, target_type TEXT NOT NULL, target_id TEXT, occurred_at_iso TEXT NOT NULL, client_ip TEXT);
INSERT INTO tenant_audit_logs_next (id, tenant_id, user_id, action, target_type, target_id, occurred_at_iso, client_ip) SELECT id, tenant_id, user_id, action, target_type, target_id, occurred_at_iso, client_ip FROM tenant_audit_logs;
DROP TABLE tenant_audit_logs;
ALTER TABLE tenant_audit_logs_next RENAME TO tenant_audit_logs;
CREATE INDEX tenant_audit_logs_by_tenant_time ON tenant_audit_logs (tenant_id, occurred_at_iso, id);
