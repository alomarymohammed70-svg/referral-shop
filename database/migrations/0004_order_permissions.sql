INSERT INTO role_permissions (role_key, permission_key)
VALUES ('system_manager', 'orders:manage')
ON CONFLICT DO NOTHING;
