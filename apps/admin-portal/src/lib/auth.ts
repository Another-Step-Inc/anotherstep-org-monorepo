import { createHash, randomBytes } from 'node:crypto';
import type { APIContext } from 'astro';
import { db } from './db';
import { portalRolesFromWordPress, primaryPortalRole } from './permissions';
import type { WordPressIdentity } from './wordpress';

const sessionCookie = 'admin_session';
const sessionDuration = 1000 * 60 * 60 * 24 * 7;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function getSessionUser(token: string | undefined) {
  if (!token) return null;
  const result = await db.query(
    `SELECT users.id, users.email, users.name, users.role,
            users.wordpress_user_id::int AS "wordpressUserId",
            users.wordpress_roles AS "wordpressRoles",
            users.portal_roles AS "portalRoles",
            users.wordpress_capabilities AS "wordpressCapabilities"
       FROM auth_sessions
       JOIN users ON users.id = auth_sessions.user_id
      WHERE auth_sessions.token_hash = $1
        AND auth_sessions.expires_at > NOW()
        AND users.active = TRUE
        AND users.wordpress_user_id IS NOT NULL`,
    [hashToken(token)],
  );
  return result.rows[0] ?? null;
}

export async function upsertWordPressUser(identity: WordPressIdentity): Promise<string> {
  const portalRoles = portalRolesFromWordPress(identity);
  const role = primaryPortalRole(portalRoles);
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [1597666, identity.id]);
    const matches = await client.query(
      `SELECT id, wordpress_user_id
         FROM users
        WHERE wordpress_user_id = $1 OR LOWER(email) = LOWER($2)
        FOR UPDATE`,
      [identity.id, identity.email],
    );
    if (matches.rows.length > 1
      || (matches.rows[0]?.wordpress_user_id !== null
        && matches.rows[0]?.wordpress_user_id !== undefined
        && Number(matches.rows[0].wordpress_user_id) !== identity.id)) {
      throw new Error('This WordPress account conflicts with an existing Portal identity.');
    }

    let userId: string;
    if (matches.rows[0]) {
      userId = matches.rows[0].id;
      await client.query(
        `UPDATE users
            SET email = LOWER($1), password_hash = NULL, name = $2, role = $3,
                wordpress_user_id = $4, wordpress_roles = $5,
                portal_roles = $6, wordpress_capabilities = $7::jsonb,
                active = TRUE, updated_at = NOW()
          WHERE id = $8`,
        [
          identity.email,
          identity.name,
          role,
          identity.id,
          identity.roles,
          portalRoles,
          JSON.stringify(identity.capabilities),
          userId,
        ],
      );
    } else {
      const inserted = await client.query(
        `INSERT INTO users
          (email, password_hash, name, role, wordpress_user_id, wordpress_roles, portal_roles, wordpress_capabilities)
         VALUES (LOWER($1), NULL, $2, $3, $4, $5, $6, $7::jsonb)
         RETURNING id`,
        [
          identity.email,
          identity.name,
          role,
          identity.id,
          identity.roles,
          portalRoles,
          JSON.stringify(identity.capabilities),
        ],
      );
      userId = inserted.rows[0].id;
    }
    await client.query('COMMIT');
    return userId;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function createSession(userId: string, context: APIContext): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + sessionDuration);
  await db.query(
    `INSERT INTO auth_sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, hashToken(token), expiresAt],
  );
  context.cookies.set(sessionCookie, token, {
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export async function destroySession(context: APIContext): Promise<void> {
  const token = context.cookies.get(sessionCookie)?.value;
  if (token) {
    await db.query('DELETE FROM auth_sessions WHERE token_hash = $1', [hashToken(token)]);
  }
  context.cookies.delete(sessionCookie, { path: '/' });
}

export async function writeAudit(
  userId: string,
  entityType: string,
  entityId: string | null,
  action: string,
  details: Record<string, unknown>,
): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (user_id, entity_type, entity_id, action, details)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, entityType, entityId, action, JSON.stringify(details)],
  );
}
