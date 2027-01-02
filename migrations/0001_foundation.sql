CREATE TABLE tenants (id TEXT PRIMARY KEY, company_name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL);
CREATE TABLE organizations (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL, parent_id TEXT, UNIQUE(tenant_id, name));
CREATE TABLE users (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, password_hash TEXT, status TEXT NOT NULL DEFAULT 'active', organization_id TEXT, created_at TEXT NOT NULL, UNIQUE(tenant_id, email));
CREATE TABLE user_organizations (user_id TEXT NOT NULL, organization_id TEXT NOT NULL, PRIMARY KEY(user_id, organization_id));
CREATE TABLE roles (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL, fixed TEXT, permissions_json TEXT NOT NULL, UNIQUE(tenant_id, name));
CREATE TABLE role_permissions (role_id TEXT NOT NULL, permission TEXT NOT NULL, PRIMARY KEY(role_id, permission));
CREATE TABLE user_roles (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, user_id TEXT NOT NULL, role_id TEXT NOT NULL);
CREATE TABLE user_role_organizations (user_role_id TEXT NOT NULL, organization_id TEXT NOT NULL, include_children INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_role_id, organization_id));
CREATE TABLE invitations (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, email TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, role_ids_json TEXT NOT NULL DEFAULT '[]', expires_at_iso TEXT NOT NULL, accepted_at_iso TEXT, created_at TEXT NOT NULL);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, tenant_id TEXT NOT NULL, expires_at_iso TEXT NOT NULL);

CREATE TABLE user_role_grants (user_id TEXT NOT NULL, tenant_id TEXT NOT NULL, role_id TEXT NOT NULL, viewable_organization_ids_json TEXT NOT NULL DEFAULT '[]', include_children INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, role_id));
