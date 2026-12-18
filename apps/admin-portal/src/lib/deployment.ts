import { createHmac } from 'node:crypto';
import { db } from './db';

export class DeploymentDeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeploymentDeliveryError';
  }
}

async function updateDelivery(
  requestId: string,
  status: 'pending' | 'sending' | 'delivered' | 'failed' | 'not_configured',
  attempts?: number,
  httpStatus?: number | null,
  error?: string | null,
): Promise<void> {
  await db.query(
    `UPDATE change_request_deployments
        SET status = $2,
            attempts = COALESCE($3, attempts),
            last_http_status = $4,
            last_error = $5,
            updated_at = NOW()
      WHERE change_request_id = $1`,
    [requestId, status, attempts ?? null, httpStatus ?? null, error ?? null],
  );
}

export async function dispatchDeployment(requestId: string): Promise<'delivered' | 'not_configured'> {
  const configuredUrl = process.env.DEV_DEPLOYMENT_WEBHOOK_URL;
  if (!configuredUrl) {
    await updateDelivery(requestId, 'not_configured', undefined, null, null);
    return 'not_configured';
  }

  const secret = process.env.DEV_DEPLOYMENT_WEBHOOK_SECRET;
  if (!secret || secret.length < 32) {
    await updateDelivery(requestId, 'failed', undefined, null, 'Deployment webhook secret is not configured.');
    throw new DeploymentDeliveryError('Deployment webhook secret is not configured.');
  }

  let url: URL;
  try {
    url = new URL(configuredUrl);
  } catch {
    await updateDelivery(requestId, 'failed', undefined, null, 'Deployment webhook URL is invalid.');
    throw new DeploymentDeliveryError('Deployment webhook URL is invalid.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    await updateDelivery(requestId, 'failed', undefined, null, 'Deployment webhook URL must use HTTP or HTTPS.');
    throw new DeploymentDeliveryError('Deployment webhook URL must use HTTP or HTTPS.');
  }
  if (import.meta.env.PROD && url.protocol !== 'https:') {
    await updateDelivery(requestId, 'failed', undefined, null, 'Deployment webhook URL must use HTTPS in production.');
    throw new DeploymentDeliveryError('Deployment webhook URL must use HTTPS in production.');
  }

  const request = await db.query(
    `SELECT cr.id, cr.request_number, cr.repository, cr.branch_name, cr.released_at,
            COALESCE(
              json_agg(json_build_object(
                'number', prs.pr_number,
                'repository', prs.repository,
                'url', prs.pr_url
              )) FILTER (WHERE prs.id IS NOT NULL),
              '[]'::json
            ) AS pull_requests
       FROM change_requests cr
       LEFT JOIN change_request_prs prs ON prs.change_request_id = cr.id
      WHERE cr.id = $1 AND cr.status = 'released'
      GROUP BY cr.id`,
    [requestId],
  );
  const record = request.rows[0];
  if (!record) {
    throw new DeploymentDeliveryError('Only a released change request can be deployed.');
  }

  const payload = JSON.stringify({
    change_request_id: record.id,
    request_number: record.request_number,
    repository: record.repository,
    branch_name: record.branch_name,
    pull_requests: record.pull_requests,
    released_at: record.released_at,
    timestamp: new Date().toISOString(),
  });
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  const attempt = await db.query(
    `UPDATE change_request_deployments
        SET status = 'sending', attempts = attempts + 1,
            last_http_status = NULL, last_error = NULL, updated_at = NOW()
      WHERE change_request_id = $1
        AND (
          status NOT IN ('sending', 'delivered')
          OR (status = 'sending' AND updated_at < NOW() - INTERVAL '5 minutes')
        )
      RETURNING attempts`,
    [requestId],
  );
  if (!attempt.rowCount) {
    throw new DeploymentDeliveryError('Deployment delivery is already in progress or has completed.');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AnotherStep-Signature': `sha256=${signature}`,
        'Idempotency-Key': record.id,
      },
      body: payload,
      signal: AbortSignal.timeout(15_000),
      redirect: 'error',
    });
  } catch {
    await updateDelivery(requestId, 'failed', Number(attempt.rows[0].attempts), null, 'Webhook delivery failed.');
    throw new DeploymentDeliveryError('Webhook delivery failed.');
  }

  if (!response.ok) {
    await updateDelivery(
      requestId,
      'failed',
      Number(attempt.rows[0].attempts),
      response.status,
      `Webhook returned HTTP ${response.status}.`,
    );
    throw new DeploymentDeliveryError(`Webhook returned HTTP ${response.status}.`);
  }

  await updateDelivery(
    requestId,
    'delivered',
    Number(attempt.rows[0].attempts),
    response.status,
    null,
  );
  return 'delivered';
}
