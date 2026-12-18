import type { APIRoute } from 'astro';
import { createSession, upsertWordPressUser, writeAudit } from '../../../lib/auth';
import {
  authenticateWordPressUser,
  WordPressApiError,
  WordPressConfigurationError,
  type WordPressIdentity,
} from '../../../lib/wordpress';

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const username = String(form.get('username') ?? '').trim();
  const applicationPassword = String(form.get('application_password') ?? '').trim();
  if (!username || !applicationPassword) {
    return context.redirect('/login?error=credentials', 303);
  }

  let identity: WordPressIdentity;
  try {
    identity = await authenticateWordPressUser(username, applicationPassword);
  } catch (error) {
    if (error instanceof WordPressConfigurationError) {
      return context.redirect('/login?error=backend-config', 303);
    }
    if (error instanceof WordPressApiError) {
      return context.redirect(error.status === 401 || error.status === 403
        ? '/login?error=credentials'
        : '/login?error=backend-unavailable', 303);
    }
    throw error;
  }

  const userId = await upsertWordPressUser(identity);
  await createSession(userId, context);
  await writeAudit(userId, 'session', null, 'signed_in', {
    wordpress_user_id: identity.id,
    wordpress_roles: identity.roles,
  });
  return context.redirect('/', 303);
};
