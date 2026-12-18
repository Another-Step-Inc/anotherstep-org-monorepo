import { createHash, createHmac, randomBytes } from 'node:crypto';

export interface StagedPostVersion {
  title: string;
  content: string;
}

export interface PendingStagedPost {
  id: number;
  status: 'pending';
  title: string;
  author: {
    id: number;
    name: string;
  };
  submitted_at: string;
  diff: {
    previous: StagedPostVersion;
    submitted: StagedPostVersion;
  };
}

export interface WordPressIdentity {
  id: number;
  email: string;
  name: string;
  roles: string[];
  capabilities: Record<string, boolean>;
}

export type StagingDecision = 'approve' | 'reject' | 'request_changes';

export class WordPressApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'WordPressApiError';
    this.status = status;
  }
}

export class WordPressConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WordPressConfigurationError';
  }
}

function apiBaseUrl(): string {
  const configuredUrl = process.env.WORDPRESS_API_URL;
  if (!configuredUrl) {
    throw new WordPressConfigurationError('Configure WORDPRESS_API_URL for the WordPress backend.');
  }
  let url: URL;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new WordPressConfigurationError('WORDPRESS_API_URL must be an absolute URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new WordPressConfigurationError('WORDPRESS_API_URL must use HTTP or HTTPS.');
  }
  return url.toString().replace(/\/+$/, '');
}

function portalSecret(): string {
  const secret = process.env.WORDPRESS_PORTAL_SHARED_SECRET;
  if (!secret || secret.length < 32) {
    throw new WordPressConfigurationError(
      'Configure WORDPRESS_PORTAL_SHARED_SECRET with a random value of at least 32 characters.',
    );
  }
  return secret;
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: Record<string, unknown>;
  credentials?: { username: string; applicationPassword: string };
  actorId?: number;
  route?: string;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const baseUrl = apiBaseUrl();
  const body = options.body ? JSON.stringify(options.body) : '';
  const headers: Record<string, string> = {};

  if (options.credentials) {
    headers.Authorization = `Basic ${Buffer.from(
      `${options.credentials.username}:${options.credentials.applicationPassword}`,
    ).toString('base64')}`;
  }

  if (options.actorId !== undefined) {
    if (!options.route || !Number.isSafeInteger(options.actorId) || options.actorId < 1) {
      throw new Error('A valid WordPress actor and REST route are required for signed requests.');
    }
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = randomBytes(16).toString('hex');
    const bodyHash = createHash('sha256').update(body).digest('hex');
    const canonical = [
      options.actorId,
      timestamp,
      nonce,
      method,
      options.route,
      bodyHash,
    ].join('\n');
    const signature = createHmac('sha256', portalSecret()).update(canonical).digest('hex');
    headers['X-AS-Portal-Actor'] = String(options.actorId);
    headers['X-AS-Portal-Timestamp'] = timestamp;
    headers['X-AS-Portal-Nonce'] = nonce;
    headers['X-AS-Portal-Signature'] = signature;
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...headers,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body || undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new WordPressApiError('The WordPress backend could not be reached.', 503);
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    result = undefined;
  }
  if (!response.ok) {
    throw new WordPressApiError(
      response.status === 401 || response.status === 403
        ? 'WordPress rejected this user or their current permissions.'
        : `The WordPress backend returned HTTP ${response.status}.`,
      response.status,
    );
  }
  return result as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isIdentity(value: unknown): value is WordPressIdentity {
  if (!isRecord(value) || !Array.isArray(value.roles) || !isRecord(value.capabilities)) return false;
  return Number.isSafeInteger(value.id)
    && Number(value.id) > 0
    && typeof value.email === 'string'
    && value.email.length > 0
    && typeof value.name === 'string'
    && value.roles.every((role) => typeof role === 'string')
    && Object.entries(value.capabilities).every(
      ([capability, granted]) => typeof capability === 'string' && typeof granted === 'boolean',
    );
}

function isPostVersion(value: unknown): value is StagedPostVersion {
  return isRecord(value) && typeof value.title === 'string' && typeof value.content === 'string';
}

function isPendingPost(value: unknown): value is PendingStagedPost {
  if (!isRecord(value) || !isRecord(value.author) || !isRecord(value.diff)) return false;
  return Number.isSafeInteger(value.id)
    && value.status === 'pending'
    && typeof value.title === 'string'
    && Number.isSafeInteger(value.author.id)
    && typeof value.author.name === 'string'
    && typeof value.submitted_at === 'string'
    && isPostVersion(value.diff.previous)
    && isPostVersion(value.diff.submitted);
}

export async function authenticateWordPressUser(
  username: string,
  applicationPassword: string,
): Promise<WordPressIdentity> {
  if (!username.trim() || !applicationPassword.trim()) {
    throw new WordPressApiError('Enter your WordPress username and Application Password.', 401);
  }
  const identity = await request<unknown>('/wp-json/anotherstep/v1/portal/identity', {
    credentials: { username: username.trim(), applicationPassword: applicationPassword.trim() },
  });
  if (!isIdentity(identity)) {
    throw new Error('The WordPress identity response did not match the expected format.');
  }
  return identity;
}

export async function getWordPressIdentity(actorId: number): Promise<WordPressIdentity> {
  const route = '/anotherstep/v1/portal/identity';
  const identity = await request<unknown>(`/wp-json${route}`, { actorId, route });
  if (!isIdentity(identity)) {
    throw new Error('The WordPress identity response did not match the expected format.');
  }
  return identity;
}

export async function listPendingStagedPosts(actorId: number): Promise<PendingStagedPost[]> {
  const route = '/anotherstep/v1/staging/pending';
  const response = await request<unknown>(`/wp-json${route}`, { actorId, route });
  if (!Array.isArray(response) || !response.every(isPendingPost)) {
    throw new Error('The WordPress pending-content response did not match the expected format.');
  }
  return response;
}

export async function decideStagedPost(
  actorId: number,
  postId: number,
  decision: StagingDecision,
  note: string,
): Promise<void> {
  const route = `/anotherstep/v1/staging/${postId}/decision`;
  await request(
    `/wp-json${route}`,
    {
      method: 'POST',
      actorId,
      route,
      body: { decision, note },
    },
  );
}
