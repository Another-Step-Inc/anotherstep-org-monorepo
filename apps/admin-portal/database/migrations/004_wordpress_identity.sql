ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN (
    'admin', 'lead', 'developer', 'qa', 'security', 'release',
    'content_author', 'content_reviewer', 'wordpress'
  ));

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS wordpress_user_id BIGINT,
  ADD COLUMN IF NOT EXISTS wordpress_roles TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS portal_roles TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS wordpress_capabilities JSONB NOT NULL DEFAULT '{}'::jsonb;

DELETE FROM auth_sessions;

CREATE UNIQUE INDEX IF NOT EXISTS users_wordpress_user_id_idx
  ON users (wordpress_user_id)
  WHERE wordpress_user_id IS NOT NULL;
