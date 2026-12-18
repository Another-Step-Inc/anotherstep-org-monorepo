import type { APIRoute } from 'astro';
import { writeAudit, upsertWordPressUser } from '../../../../lib/auth';
import { db, isUuid } from '../../../../lib/db';
import { DeploymentDeliveryError, dispatchDeployment } from '../../../../lib/deployment';
import { portalRolesFromWordPress } from '../../../../lib/permissions';
import { getWordPressIdentity, WordPressApiError, WordPressConfigurationError } from '../../../../lib/wordpress';

export const POST: APIRoute = async (context) => {
  const user = context.locals.user!;
  const requestId = context.params.id;
  if (!isUuid(requestId)) return context.redirect('/change', 303);

  let roles: string[];
  try {
    const identity = await getWordPressIdentity(user.wordpressUserId);
    await upsertWordPressUser(identity);
    roles = portalRolesFromWordPress(identity);
  } catch (error) {
    if (error instanceof WordPressConfigurationError) {
      return context.redirect(`/change/${requestId}?error=backend-config`, 303);
    }
    if (error instanceof WordPressApiError) {
      return context.redirect(`/change/${requestId}?error=backend-auth`, 303);
    }
    throw error;
  }
  if (!roles.includes('release') && !roles.includes('admin')) {
    return context.redirect(`/change/${requestId}?error=not-authorized`, 303);
  }

  const deployment = await db.query(
    `SELECT d.status, d.updated_at
       FROM change_request_deployments d
       JOIN change_requests cr ON cr.id = d.change_request_id
      WHERE d.change_request_id = $1 AND cr.status = 'released'`,
    [requestId],
  );
  const status = deployment.rows[0]?.status;
  const staleSending = status === 'sending'
    && Date.now() - new Date(deployment.rows[0].updated_at).getTime() > 5 * 60 * 1000;
  if (!deployment.rowCount || (!['failed', 'not_configured'].includes(status) && !staleSending)) {
    return context.redirect(`/change/${requestId}`, 303);
  }

  try {
    const result = await dispatchDeployment(requestId);
    await writeAudit(user.id, 'change_request', requestId, `deployment_${result}`, { retry: true });
  } catch (error) {
    if (!(error instanceof DeploymentDeliveryError)) throw error;
    await writeAudit(user.id, 'change_request', requestId, 'deployment_failed', {
      message: error.message,
      retry: true,
    });
    return context.redirect(`/change/${requestId}?error=deployment`, 303);
  }
  return context.redirect(`/change/${requestId}?notice=deployment-retried`, 303);
};
