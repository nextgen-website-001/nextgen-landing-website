// Admin API router (API Gateway HTTP API, payload format 2.0).
// API Gateway has already verified the Cognito JWT (signature, issuer, audience,
// expiry, scope); this code adds a group check, input validation and the
// draft/publish logic. All AWS calls go through the injected `store`.
import { validateContent, validateUpload, UPLOAD_TYPES, MAX_UPLOAD_BYTES } from './schema.mjs';

export const DRAFT_KEY = 'content/draft.json';
export const LIVE_KEY = 'content/content.json';
const MAX_CONTENT_BYTES = 512 * 1024;
const MAX_SMALL_BYTES = 4 * 1024;

export class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

const json = (status, body, headers = {}) => ({
  statusCode: status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  body: JSON.stringify(body),
});

const header = (event, name) => {
  const h = event.headers || {};
  return h[name] ?? h[name.toLowerCase()] ?? Object.entries(h).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
};

function readBody(event, limit, { optional = false } = {}) {
  let raw = event.body ?? '';
  if (event.isBase64Encoded) raw = Buffer.from(raw, 'base64').toString('utf8');
  if (Buffer.byteLength(raw, 'utf8') > limit) throw new HttpError(413, `Request body is larger than ${Math.round(limit / 1024)} KB`);
  if (raw.trim() === '') {
    if (optional) return {};
    throw new HttpError(400, 'Request body is empty');
  }
  try { return JSON.parse(raw); } catch { throw new HttpError(400, 'Request body is not valid JSON'); }
}

function groupsOf(claims) {
  const g = claims['cognito:groups'];
  if (Array.isArray(g)) return g;
  if (typeof g === 'string') return g.replace(/^\[|\]$/g, '').split(/[\s,]+/).filter(Boolean);
  return [];
}

// "abc" or W/"abc" -> "abc" (S3 wants the quoted form back)
const normEtag = (e) => (e ? String(e).replace(/^W\//, '').trim() : undefined);

export function createApp({ store, presign, env, log = () => {}, uuid, now = () => new Date() }) {
  const adminGroup = env.ADMIN_GROUP || 'admins';

  async function getContent() {
    const draft = await store.get(DRAFT_KEY);
    const doc = draft || (await store.get(LIVE_KEY));
    if (!doc) throw new HttpError(404, 'No content found. Run the seed script first.');
    const headers = { 'x-content-source': draft ? 'draft' : 'published' };
    if (draft) headers.etag = draft.etag;
    return { statusCode: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }, body: doc.body };
  }

  async function putContent(event) {
    const content = readBody(event, MAX_CONTENT_BYTES);
    const errors = validateContent(content);
    if (errors.length) throw new HttpError(422, 'Content is not valid', errors);
    const ifMatch = normEtag(header(event, 'if-match'));
    const ifNoneMatch = header(event, 'if-none-match') === '*' ? '*' : undefined;
    const { etag } = await store.put(DRAFT_KEY, JSON.stringify(content), { ifMatch, ifNoneMatch, cacheControl: 'no-store' });
    return json(200, { saved: true, etag }, { etag });
  }

  async function publish(event) {
    readBody(event, MAX_SMALL_BYTES, { optional: true });
    const ifMatch = normEtag(header(event, 'if-match'));
    const draft = await store.get(DRAFT_KEY, { ifMatch });
    if (!draft) throw new HttpError(409, 'There is no draft to publish. Save a draft first.');

    let content;
    try { content = JSON.parse(draft.body); } catch { throw new HttpError(422, 'The saved draft is not valid JSON'); }
    const errors = validateContent(content);
    if (errors.length) throw new HttpError(422, 'The saved draft is not valid', errors);

    content.updatedAt = now().toISOString();
    const body = JSON.stringify(content);
    const live = await store.put(LIVE_KEY, body, { cacheControl: 'public, max-age=60' });
    // Keep the draft identical to what is live, so "draft = published" after publishing.
    const saved = await store.put(DRAFT_KEY, body, { cacheControl: 'no-store' });

    let invalidationId = null;
    try {
      invalidationId = await store.invalidate([`/${LIVE_KEY}`]);
    } catch (e) {
      // Published anyway; the 60 s cache TTL covers a failed invalidation.
      log({ level: 'error', msg: 'invalidation failed', error: e.name, detail: e.message });
    }
    return json(200, { published: true, updatedAt: content.updatedAt, version: live.versionId ?? null, etag: saved.etag, invalidationId }, { etag: saved.etag });
  }

  async function uploadUrl(event) {
    const body = readBody(event, MAX_SMALL_BYTES);
    const errors = validateUpload(body);
    if (errors.length) throw new HttpError(422, 'Upload request is not valid', errors);
    const key = `media/${uuid()}.${UPLOAD_TYPES[body.contentType]}`;
    const post = await presign({ key, contentType: body.contentType, maxBytes: MAX_UPLOAD_BYTES });
    return json(200, { ...post, key, path: `/${key}`, maxBytes: MAX_UPLOAD_BYTES });
  }

  const routes = {
    'GET /content': getContent,
    'PUT /content': putContent,
    'POST /publish': publish,
    'POST /upload-url': uploadUrl,
  };

  return async function handler(event, context = {}) {
    const started = Date.now();
    const route = event.routeKey;
    const claims = event.requestContext?.authorizer?.jwt?.claims || {};
    let res;
    try {
      const fn = routes[route];
      if (!fn) throw new HttpError(404, 'Not found');
      if (claims.token_use !== 'access') throw new HttpError(401, 'An access token is required');
      if (!groupsOf(claims).includes(adminGroup)) throw new HttpError(403, `User is not in the "${adminGroup}" group`);
      res = await fn(event);
    } catch (e) {
      if (e instanceof HttpError) {
        res = json(e.status, { error: e.message, ...(e.details ? { details: e.details } : {}) });
      } else if (e?.name === 'PreconditionFailed' || e?.name === 'ConditionalRequestConflict' || e?.$metadata?.httpStatusCode === 412) {
        res = json(412, { error: 'The draft was changed somewhere else (another tab or person). Reload to get the latest draft.' });
      } else {
        log({ level: 'error', msg: 'unhandled error', route, error: e?.name, detail: e?.message, stack: e?.stack });
        res = json(500, { error: 'Internal error' });
      }
    }
    log({
      level: res.statusCode >= 500 ? 'error' : 'info',
      msg: 'request',
      route,
      status: res.statusCode,
      user: claims.sub,
      username: claims.username,
      ms: Date.now() - started,
      requestId: context.awsRequestId || event.requestContext?.requestId,
    });
    return res;
  };
}
