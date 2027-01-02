UPDATE users SET email = lower(email)
WHERE email <> lower(email)
  AND NOT EXISTS (
    SELECT 1 FROM users AS other
    WHERE other.tenant_id = users.tenant_id
      AND other.id <> users.id
      AND lower(other.email) = lower(users.email)
  );
