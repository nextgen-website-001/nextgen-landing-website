import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp, DRAFT_KEY, LIVE_KEY } from '../src/app.mjs';

const seedBody = () => {
  const c = JSON.parse(readFileSync(new URL('../../../seed/content.json', import.meta.url), 'utf8'));
  delete c._demo;
  return c;
};

function fakeStore(initial = {}) {
  const objects = new Map(Object.entries(initial).map(([k, body], i) => [k, { body, etag: `"e${i}"` }]));
  let n = 100;
  const calls = { invalidations: [], puts: [] };
  return {
    objects, calls,
    async get(key, { ifMatch } = {}) {
      const o = objects.get(key);
      if (!o) return null;
      if (ifMatch && ifMatch !== o.etag) { const e = new Error('pf'); e.name = 'PreconditionFailed'; throw e; }
      return { ...o };
    },
    async put(key, body, opts = {}) {
      const o = objects.get(key);
      if (opts.ifMatch && (!o || o.etag !== opts.ifMatch)) { const e = new Error('pf'); e.name = 'PreconditionFailed'; throw e; }
      if (opts.ifNoneMatch === '*' && o) { const e = new Error('pf'); e.name = 'PreconditionFailed'; throw e; }
      const etag = `"e${n++}"`;
      objects.set(key, { body, etag, cacheControl: opts.cacheControl });
      calls.puts.push(key);
      return { etag, versionId: `v${n}` };
    },
    async invalidate(paths) { calls.invalidations.push(paths); return 'I123'; },
  };
}

const claims = { sub: 'u1', username: 'u1', token_use: 'access', 'cognito:groups': '[admins]' };
const ev = (routeKey, { body, headers = {}, c = claims } = {}) => ({
  routeKey, headers, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  requestContext: { requestId: 'r1', authorizer: { jwt: { claims: c } } },
});
const make = (store) => createApp({
  store, env: {}, uuid: () => '11111111-2222-4333-8444-555555555555', now: () => new Date('2027-01-01T00:00:00Z'),
  presign: async ({ key, contentType, maxBytes }) => ({ url: 'https://b.s3/', fields: { key, 'Content-Type': contentType, max: maxBytes } }),
});
const parse = (r) => JSON.parse(r.body);

test('GET /content falls back to the published file', async () => {
  const live = JSON.stringify(seedBody());
  const r = await make(fakeStore({ [LIVE_KEY]: live }))(ev('GET /content'));
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['x-content-source'], 'published');
  assert.equal(r.headers.etag, undefined);
  assert.equal(r.body, live);
});

test('GET /content prefers the draft and returns its ETag', async () => {
  const r = await make(fakeStore({ [LIVE_KEY]: '{"a":1}', [DRAFT_KEY]: '{"b":2}' }))(ev('GET /content'));
  assert.equal(r.headers['x-content-source'], 'draft');
  assert.equal(r.headers.etag, '"e1"');
  assert.deepEqual(parse(r), { b: 2 });
});

test('GET /content with nothing stored is 404', async () => {
  assert.equal((await make(fakeStore())(ev('GET /content'))).statusCode, 404);
});

test('auth: needs an access token in the admins group', async () => {
  const app = make(fakeStore({ [LIVE_KEY]: '{}' }));
  assert.equal((await app(ev('GET /content', { c: { ...claims, token_use: 'id' } }))).statusCode, 401);
  assert.equal((await app(ev('GET /content', { c: { ...claims, 'cognito:groups': '[editors]' } }))).statusCode, 403);
  assert.equal((await app(ev('GET /content', { c: { ...claims, 'cognito:groups': undefined } }))).statusCode, 403);
  assert.equal((await app(ev('GET /content', { c: { ...claims, 'cognito:groups': ['admins'] } }))).statusCode, 200);
  assert.equal((await app(ev('GET /content', { c: { ...claims, 'cognito:groups': '[editors admins]' } }))).statusCode, 200);
});

test('unknown route is 404', async () => {
  assert.equal((await make(fakeStore())(ev('DELETE /content'))).statusCode, 404);
});

test('PUT /content validates and saves the draft', async () => {
  const store = fakeStore();
  const app = make(store);
  const bad = seedBody(); bad.hacker = true;
  const r1 = await app(ev('PUT /content', { body: bad }));
  assert.equal(r1.statusCode, 422);
  assert.deepEqual(parse(r1).details, [{ path: 'hacker', message: 'is not an allowed field' }]);
  assert.equal(store.objects.has(DRAFT_KEY), false);

  const r2 = await app(ev('PUT /content', { body: seedBody(), headers: { 'If-None-Match': '*' } }));
  assert.equal(r2.statusCode, 200);
  assert.ok(parse(r2).etag);
  assert.equal(store.objects.get(DRAFT_KEY).cacheControl, 'no-store');
});

test('PUT /content: stale ETag is 412', async () => {
  const store = fakeStore({ [DRAFT_KEY]: JSON.stringify(seedBody()) });
  const app = make(store);
  const r = await app(ev('PUT /content', { body: seedBody(), headers: { 'if-match': '"old"' } }));
  assert.equal(r.statusCode, 412);
  const ok = await app(ev('PUT /content', { body: seedBody(), headers: { 'if-match': 'W/"e0"' } }));
  assert.equal(ok.statusCode, 200);
  // A second tab that thinks there is no draft yet also gets 412.
  assert.equal((await app(ev('PUT /content', { body: seedBody(), headers: { 'if-none-match': '*' } }))).statusCode, 412);
});

test('PUT /content: body limits and bad JSON', async () => {
  const app = make(fakeStore());
  assert.equal((await app(ev('PUT /content', { body: '{nope' }))).statusCode, 400);
  assert.equal((await app(ev('PUT /content', { body: '' }))).statusCode, 400);
  assert.equal((await app(ev('PUT /content', { body: 'x'.repeat(512 * 1024 + 1) }))).statusCode, 413);
  const b64 = { ...ev('PUT /content'), body: Buffer.from(JSON.stringify(seedBody())).toString('base64'), isBase64Encoded: true };
  assert.equal((await app(b64)).statusCode, 200);
});

test('POST /publish copies the draft live, stamps updatedAt and invalidates', async () => {
  const store = fakeStore({ [LIVE_KEY]: '{}', [DRAFT_KEY]: JSON.stringify(seedBody()) });
  const r = await make(store)(ev('POST /publish', { headers: { 'if-match': '"e1"' } }));
  assert.equal(r.statusCode, 200);
  const body = parse(r);
  assert.equal(body.updatedAt, '2027-01-01T00:00:00.000Z');
  assert.equal(body.invalidationId, 'I123');
  const live = JSON.parse(store.objects.get(LIVE_KEY).body);
  assert.equal(live.updatedAt, '2027-01-01T00:00:00.000Z');
  assert.equal(store.objects.get(LIVE_KEY).cacheControl, 'public, max-age=60');
  assert.equal(store.objects.get(DRAFT_KEY).body, store.objects.get(LIVE_KEY).body);
  assert.equal(body.etag, store.objects.get(DRAFT_KEY).etag);
  assert.deepEqual(store.calls.invalidations, [['/content/content.json']]);
});

test('POST /publish: stale ETag, missing or invalid draft', async () => {
  assert.equal((await make(fakeStore({ [DRAFT_KEY]: '{}' }))(ev('POST /publish', { headers: { 'if-match': '"zzz"' } }))).statusCode, 412);
  assert.equal((await make(fakeStore({ [LIVE_KEY]: '{}' }))(ev('POST /publish'))).statusCode, 409);
  const store = fakeStore({ [LIVE_KEY]: '{"keep":1}', [DRAFT_KEY]: '{"bad":1}' });
  assert.equal((await make(store)(ev('POST /publish'))).statusCode, 422);
  assert.equal(store.objects.get(LIVE_KEY).body, '{"keep":1}');
});

test('POST /publish still succeeds if the invalidation fails', async () => {
  const store = fakeStore({ [DRAFT_KEY]: JSON.stringify(seedBody()) });
  store.invalidate = async () => { throw new Error('throttled'); };
  const r = await make(store)(ev('POST /publish'));
  assert.equal(r.statusCode, 200);
  assert.equal(parse(r).invalidationId, null);
});

test('POST /upload-url returns a presigned POST for media/{uuid}.{ext}', async () => {
  const app = make(fakeStore());
  const r = await app(ev('POST /upload-url', { body: { contentType: 'image/webp', size: 1234 } }));
  assert.equal(r.statusCode, 200);
  const b = parse(r);
  assert.equal(b.key, 'media/11111111-2222-4333-8444-555555555555.webp');
  assert.equal(b.path, '/media/11111111-2222-4333-8444-555555555555.webp');
  assert.equal(b.fields['Content-Type'], 'image/webp');
  assert.equal(b.maxBytes, 2097152);
  assert.equal((await app(ev('POST /upload-url', { body: { contentType: 'image/gif', size: 10 } }))).statusCode, 422);
  assert.equal((await app(ev('POST /upload-url', { body: { contentType: 'image/png', size: 3e6 } }))).statusCode, 422);
});

test('unexpected errors are 500 without details', async () => {
  const store = fakeStore();
  store.get = async () => { throw new Error('boom secret'); };
  const r = await make(store)(ev('GET /content'));
  assert.equal(r.statusCode, 500);
  assert.equal(r.body.includes('secret'), false);
});
