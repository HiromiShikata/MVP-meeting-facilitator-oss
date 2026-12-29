UPDATE roles
SET permissions_json = (
  SELECT json_group_array(permission)
  FROM (
    SELECT value AS permission FROM json_each(roles.permissions_json)
    UNION
    SELECT value AS permission FROM json_each('["manageContract","exportTenantData","manageIdentityProvider","viewAuditLog"]')
  )
)
WHERE fixed = 'owner';
