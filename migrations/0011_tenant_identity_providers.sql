CREATE TABLE tenant_identity_providers (
  tenant_id TEXT PRIMARY KEY,
  protocol TEXT NOT NULL CHECK (protocol IN ('openIdConnect', 'saml')),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  issuer TEXT,
  client_id TEXT,
  encrypted_client_secret TEXT,
  saml_entity_id TEXT,
  saml_sso_url TEXT,
  saml_certificate_pem TEXT,
  updated_at_iso TEXT NOT NULL,
  CHECK (
    (protocol = 'openIdConnect'
      AND issuer IS NOT NULL AND client_id IS NOT NULL AND encrypted_client_secret IS NOT NULL
      AND saml_entity_id IS NULL AND saml_sso_url IS NULL AND saml_certificate_pem IS NULL)
    OR
    (protocol = 'saml'
      AND issuer IS NULL AND client_id IS NULL AND encrypted_client_secret IS NULL
      AND saml_entity_id IS NOT NULL AND saml_sso_url IS NOT NULL AND saml_certificate_pem IS NOT NULL)
  )
);

CREATE TABLE tenant_sign_on_requests (
  state_hash TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  nonce_hash TEXT,
  encrypted_pkce_verifier TEXT,
  encrypted_saml_request_id TEXT,
  expires_at_iso TEXT NOT NULL,
  used_at_iso TEXT,
  CHECK (
    (nonce_hash IS NOT NULL AND encrypted_pkce_verifier IS NOT NULL AND encrypted_saml_request_id IS NULL)
    OR
    (nonce_hash IS NULL AND encrypted_pkce_verifier IS NULL AND encrypted_saml_request_id IS NOT NULL)
  )
);

CREATE TABLE used_saml_assertions (
  tenant_id TEXT NOT NULL,
  assertion_id TEXT NOT NULL,
  used_at_iso TEXT NOT NULL,
  not_on_or_after_iso TEXT NOT NULL,
  PRIMARY KEY (tenant_id, assertion_id)
);
