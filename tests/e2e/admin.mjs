// Admin UI end-to-end checks. The real admin page (from a build that has js/config.js
// filled in, e.g. `npm run dev:admin` or the deployed site) runs in Chrome; the admin
// API and S3 are mocked with the real Lambda validator, so no account is needed.
// The sign-in redirect is checked against the real Cognito domain.
// Usage: BASE_URL=https://dxxxx.cloudfront.net node tests/e2e/admin.mjs
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateContent } from '../../lambda/admin-api/src/schema.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const B = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const SHOTS = process.env.SCREENSHOTS || ''; // folder for screenshots, optional
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const cfgText = await (await fetch(`${B}/js/config.js`)).text();
if (!/apiUrl:\s*"https:/.test(cfgText)) {
  console.log(`SKIP admin tests: ${B}/js/config.js has no apiUrl. Run against a build from scripts/build-site.sh (npm run dev:admin) or the deployed site.`);
  process.exit(0);
}
// Upload target: the bucket origin the site's CSP allows (any S3 URL works locally).
const csp = (await fetch(`${B}/`)).headers.get('content-security-policy') || '';
const BUCKET_URL = `${csp.match(/https:\/\/[a-z0-9.-]+\.s3\.[a-z0-9-]+\.amazonaws\.com/)?.[0] || 'https://bucket.s3.ap-south-1.amazonaws.com'}/`;
const isApi = (u) => u.hostname.includes('.execute-api.');
const isS3 = (u) => u.hostname.includes('.s3.') && u.hostname.endsWith('.amazonaws.com');
const seed = JSON.parse(readFileSync(join(ROOT, 'seed/content.json'), 'utf8'));
delete seed._demo;

const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const idToken = `${b64({ alg: 'none' })}.${b64({ email: 'owner@example.com' })}.sig`;

function server() {
  const s = { draft: null, etag: null, n: 0, calls: [], next: null, uploads: [] };
  s.handle = async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': B, 'access-control-expose-headers': 'etag, x-content-source', 'access-control-allow-headers': 'authorization, content-type, if-match, if-none-match', 'access-control-allow-methods': 'GET, PUT, POST' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname;
    const h = req.headers();
    s.calls.push({ method: req.method(), path, auth: h.authorization, ifMatch: h['if-match'], ifNoneMatch: h['if-none-match'] });
    const json = (status, body, extra = {}) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });
    if (s.next) { const n = s.next; s.next = null; return json(n.status, n.body); }
    if (h.authorization !== 'Bearer fake-access') return json(401, { message: 'Unauthorized' });
    if (req.method() === 'GET' && path === '/content') {
      if (s.draft) return json(200, s.draft, { etag: s.etag, 'x-content-source': 'draft' });
      return json(200, seed, { 'x-content-source': 'published' });
    }
    if (req.method() === 'PUT' && path === '/content') {
      const body = JSON.parse(req.postData());
      const errors = validateContent(body);
      if (errors.length) return json(422, { error: 'Content is not valid', details: errors });
      if (h['if-match'] && h['if-match'] !== s.etag) return json(412, { error: 'changed' });
      if (h['if-none-match'] === '*' && s.draft) return json(412, { error: 'changed' });
      s.draft = body; s.etag = `"e${++s.n}"`;
      return json(200, { saved: true, etag: s.etag }, { etag: s.etag });
    }
    if (req.method() === 'POST' && path === '/publish') {
      if (h['if-match'] && h['if-match'] !== s.etag) return json(412, { error: 'changed' });
      s.draft.updatedAt = '2027-01-01T10:00:00.000Z'; s.etag = `"e${++s.n}"`; s.published = structuredClone(s.draft);
      return json(200, { published: true, updatedAt: s.draft.updatedAt, etag: s.etag, invalidationId: 'I1' }, { etag: s.etag });
    }
    if (req.method() === 'POST' && path === '/upload-url') {
      const body = JSON.parse(req.postData());
      s.uploadRequest = body;
      return json(200, { url: BUCKET_URL, fields: { key: 'media/test.webp', 'Content-Type': body.contentType, Policy: 'x' }, key: 'media/test.webp', path: '/media/test.webp', maxBytes: 2097152 });
    }
    return json(404, { error: 'Not found' });
  };
  return s;
}

async function open({ signedIn = true, w = 1440, path = '/admin/' } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
  if (signedIn) {
    await ctx.addInitScript(([tok]) => {
      if (sessionStorage.getItem('ng_access_token')) return;
      sessionStorage.setItem('ng_access_token', 'fake-access');
      sessionStorage.setItem('ng_id_token', tok);
      sessionStorage.setItem('ng_refresh_token', 'fake-refresh');
      sessionStorage.setItem('ng_expires_at', String(Date.now() + 3600e3));
    }, [idToken]);
  }
  const s = server();
  await ctx.route(isApi, s.handle);
  await ctx.route('**/content/content.json*', (r) => r.fulfill({ json: s.published || seed }));
  await ctx.route(isS3, async (r) => {
    s.uploads.push(r.request().postDataBuffer()?.length || 0);
    r.fulfill({ status: 204, headers: { 'access-control-allow-origin': B } });
  });
  await ctx.route('**/media/test.webp', (r) => r.fulfill({ path: join(ROOT, 'site/img/trainer-sm.webp'), contentType: 'image/webp' }));
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && p.errs.push(m.text()));
  await p.goto(B + path, { waitUntil: 'networkidle' });
  return { p, s, ctx };
}
const status = (p) => p.locator('#status-text').textContent();
const nav = (p, name) => p.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name });

// ---------------------------------------------------------------- 1. load + sections
{
  const { p, ctx } = await open();
  ok(await p.locator('#shell').isVisible(), 'signed-in admin sees the editor');
  ok((await status(p)) === 'Published', `status starts as Published (got "${await status(p)}")`);
  ok(await p.locator('#btn-save').isDisabled(), 'Save disabled with no changes');
  ok((await p.locator('#user-email').textContent()) === 'owner@example.com', 'shows signed-in email');
  ok(await p.locator('meta[name="robots"][content*="noindex"]').count() === 1, 'noindex meta present');
  for (const [name, file] of [['Site settings'], ['Hero and stats', 'hero'], ['Why NextGen'], ['Project and screenshots', 'project'], ['Batch', 'batch'], ['Curriculum'], ['Videos', 'videos'], ['Testimonials'], ['FAQ'], ['Trainer', 'trainer']]) {
    await nav(p, name).click();
    ok((await p.locator('#section-title').textContent()) === name && (await p.locator('.card').count()) > 0, `section renders: ${name}`);
    if (file) if (SHOTS) await p.screenshot({ path: `${SHOTS}/admin-${file}-1440.png`, fullPage: true });
  }
  ok((await status(p)) === 'Published', 'browsing sections does not mark anything dirty');
  await nav(p, 'Batch').click();
  ok((await p.locator('input[type="datetime-local"]').inputValue()) === '2027-01-11T19:00', 'start date shown in IST');
  ok(p.errs.length === 0, `no console errors: ${JSON.stringify(p.errs)}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 2. edit, save, publish
{
  const { p, s, ctx } = await open();
  await nav(p, 'Hero and stats').click();
  await p.getByLabel(/^Headline( \*)?$/).fill('Learn DevOps the *production* way');
  ok((await status(p)) === 'Unsaved changes', 'editing shows "Unsaved changes"');
  await p.keyboard.press('Control+s');
  await p.waitForFunction(() => document.querySelector('#status-text').textContent === 'Draft saved, not published');
  const put1 = s.calls.find((c) => c.method === 'PUT');
  ok(put1.ifNoneMatch === '*' && !put1.ifMatch, 'first save creates the draft with If-None-Match: *');
  ok(put1.auth === 'Bearer fake-access', 'API called with bearer access token');
  ok(s.draft.hero.headline === 'Learn DevOps the *production* way', 'draft contains the edit');

  await p.getByLabel(/^Subheadline( \*)?$/).fill('Changed again');
  await p.locator('#btn-save').click();
  await p.waitForFunction(() => document.querySelector('#status-text').textContent === 'Draft saved, not published');
  ok(s.calls.filter((c) => c.method === 'PUT')[1].ifMatch === '"e1"', 'second save sends If-Match with the draft ETag');

  // datetime + nullable number
  await nav(p, 'Batch').click();
  await p.getByLabel(/^Start\ date\ and\ time\ \(India\ time\)( \*)?$/).fill('2027-02-01T18:30');
  await p.getByLabel(/^Seat\ cap( \*)?$/).fill('');
  await p.locator('#btn-save').click();
  await p.waitForFunction(() => document.querySelector('#status-text').textContent === 'Draft saved, not published');
  ok(s.draft.batch.startDate === '2027-02-01T18:30:00+05:30', `date stored as ISO with IST offset (${s.draft.batch.startDate})`);
  ok(s.draft.batch.seatsTotal === null, 'empty seat cap saved as null (hidden on site)');

  await p.locator('#btn-publish').click();
  ok(await p.getByRole('dialog').isVisible(), 'publish asks for confirmation');
  await p.getByRole('button', { name: 'Publish', exact: true }).last().click();
  await p.waitForFunction(() => document.querySelector('#status-text').textContent === 'Published');
  ok(s.calls.find((c) => c.path === '/publish').ifMatch === '"e3"', 'publish sends If-Match with the latest draft ETag');
  ok(s.published?.hero.headline === 'Learn DevOps the *production* way', 'published content matches the draft');
  ok(/Live version from/.test(await p.locator('#published-at').textContent()), 'shows live version time');
  ok(await p.locator('#btn-publish').isDisabled(), 'Publish disabled once live = draft');
  ok(p.errs.length === 0, `no console errors: ${JSON.stringify(p.errs)}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 3. lists
{
  const { p, s, ctx } = await open();
  await nav(p, 'FAQ').click();
  const items = p.locator('.list .item');
  const n0 = await items.count();
  await p.getByRole('button', { name: 'Add question' }).click();
  ok((await items.count()) === n0 + 1, 'add creates a new item');
  ok(await p.evaluate(() => document.activeElement?.closest('.item') === document.querySelector('.list .item:last-child')), 'focus moves into the new item');
  await p.locator('.list .item:last-child').getByLabel(/^Question( \*)?$/).fill('Is there a refund policy?');
  await p.locator('.list .item:last-child').getByLabel(/^Answer( \*)?$/).fill('Yes, within 7 days.');
  ok((await p.locator('.list .item:last-child .item__title-text').textContent()) === 'Is there a refund policy?', 'item title updates while typing');

  // visibility toggle
  await p.locator('.list .item').first().locator('.switch input').click();
  ok(await p.locator('.list .item').first().evaluate((el) => el.classList.contains('is-hidden')), 'hide toggle marks the item hidden');

  // keyboard reorder
  const firstTitle = await p.locator('.list .item').first().locator('.item__title-text').textContent();
  await p.locator('.list .item').first().locator('.item__handle').focus();
  await p.keyboard.press('ArrowDown');
  ok((await p.locator('.list .item').nth(1).locator('.item__title-text').textContent()) === firstTitle, 'ArrowDown on the handle moves the item down');
  ok(await p.evaluate(() => document.activeElement.classList.contains('item__handle')), 'focus stays on the moved handle');

  // drag reorder (mouse)
  const handles = p.locator('.list .item .item__handle');
  const lastBox = await p.locator('.list .item').nth(3).boundingBox();
  const hb = await handles.nth(0).boundingBox();
  const draggedTitle = await p.locator('.list .item').first().locator('.item__title-text').textContent();
  await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await p.mouse.down();
  await p.mouse.move(hb.x + hb.width / 2, lastBox.y + lastBox.height - 4, { steps: 12 });
  await p.mouse.up();
  ok((await p.locator('.list .item').nth(3).locator('.item__title-text').textContent()) === draggedTitle, 'drag and drop reorders');

  // delete with confirm
  const before = await items.count();
  await p.locator('.list .item').nth(2).getByRole('button', { name: /^Delete/ }).click();
  await p.getByRole('button', { name: 'Cancel' }).click();
  ok((await items.count()) === before, 'cancel keeps the item');
  await p.locator('.list .item').nth(2).getByRole('button', { name: /^Delete/ }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await p.waitForFunction((n) => document.querySelectorAll('.list .item').length === n, before - 1, { timeout: 3000 }).catch(() => {});
  ok((await items.count()) === before - 1, 'confirm deletes the item');

  await p.locator('#btn-save').click();
  await p.waitForFunction(() => document.querySelector('#status-text').textContent === 'Draft saved, not published');
  const faq = s.draft.faq;
  ok(faq.every((f, i) => f.order === i + 1), 'order renumbered 1..n after reorder');
  ok(faq.some((f) => f.q === 'Is there a refund policy?' && /^[0-9a-f-]{36}$/.test(f.id) && f.visible === true), 'new item saved with uuid, visible, order');
  ok(faq.filter((f) => f.visible === false).length === 1, 'hidden item saved as visible:false');
  ok(validateContent(s.draft).length === 0, 'saved draft passes the server schema');
  ok(p.errs.length === 0, `no console errors: ${JSON.stringify(p.errs)}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 4. YouTube + image upload
{
  const { p, s, ctx } = await open();
  await nav(p, 'Project and screenshots').click();
  const yt = p.getByLabel(/^Demo\ video( \*)?$/);
  await yt.fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s');
  ok((await yt.inputValue()) === 'dQw4w9WgXcQ', 'watch URL -> video ID');
  ok(await p.locator('.field--youtube .yt-thumb').first().isVisible(), 'thumbnail preview shown');
  await yt.fill('https://youtu.be/dQw4w9WgXcQ?si=abc'); ok((await yt.inputValue()) === 'dQw4w9WgXcQ', 'youtu.be URL -> ID');
  await yt.fill('https://youtube.com/shorts/dQw4w9WgXcQ'); ok((await yt.inputValue()) === 'dQw4w9WgXcQ', 'shorts URL -> ID');
  await yt.fill('https://vimeo.com/123');
  ok(/not a YouTube/.test(await p.locator('.field--youtube .field__err').first().textContent()), 'non-YouTube link shows an error');
  await yt.fill('dQw4w9WgXcQ');

  const fileInput = p.locator('.field--image').first().locator('input[type="file"]');
  await fileInput.setInputFiles(join(ROOT, 'site/img/og-cover.png'));
  await p.waitForFunction(() => document.querySelector('.field--image .img-field__url').value === '/media/test.webp');
  ok(s.uploadRequest.contentType === 'image/webp' && s.uploadRequest.size <= 2097152, `upload converted to WebP (${s.uploadRequest.size} bytes)`);
  ok(s.uploads.length === 1 && s.uploads[0] > 0, 'file POSTed to S3');
  ok(await p.locator('.field--image').first().locator('.img-field__preview').isVisible(), 'preview shows the uploaded image');

  const svg = join(tmpdir(), 'ng-e2e.gif'); writeFileSync(svg, Buffer.from('R0lGODlhAQABAAAAACw=', 'base64'));
  await fileInput.setInputFiles(svg);
  await p.waitForFunction(() => /JPEG, PNG or WebP/.test(document.querySelector('.field--image .field__err').textContent));
  ok(true, 'GIF rejected before upload');

  await p.locator('#btn-save').click();
  await p.waitForFunction(() => document.querySelector('#status-text').textContent === 'Draft saved, not published');
  ok(s.draft.project.architectureImage === '/media/test.webp' && s.draft.project.demoVideoId === 'dQw4w9WgXcQ', 'image path and video ID saved');
  ok(p.errs.length === 0, `no console errors: ${JSON.stringify(p.errs)}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 5. server errors
{
  const { p, s, ctx } = await open();
  await nav(p, 'Site settings').click();
  await p.getByLabel(/^Brand\ name( \*)?$/).fill('X');
  s.next = { status: 422, body: { error: 'Content is not valid', details: [{ path: 'faq[0].q', message: 'is required' }] } };
  await p.locator('#btn-save').click();
  await p.waitForSelector('#errors:not([hidden])');
  ok(/faq\[0\]\.q/.test(await p.locator('#errors').textContent()), '422 details listed');
  await p.locator('#errors button').first().click();
  ok((await p.locator('#section-title').textContent()) === 'FAQ', 'clicking an error opens its section');
  ok((await status(p)) === 'Unsaved changes', 'still unsaved after a failed save');

  s.next = { status: 412, body: { error: 'changed' } };
  await p.locator('#btn-save').click();
  await p.waitForSelector('dialog[open]');
  ok(/changed somewhere else/.test(await p.locator('dialog').textContent()), '412 explains the conflict');
  await p.getByRole('button', { name: 'Keep editing' }).click();

  s.next = { status: 401, body: { message: 'Unauthorized' } };
  await p.locator('#btn-save').click();
  await p.waitForSelector('dialog[open]');
  ok(/Session expired/.test(await p.locator('dialog').textContent()), '401 shows session expired');
  ok(await p.evaluate(() => JSON.parse(sessionStorage.getItem('ng_admin_stash')).content.site.brandName === 'X'), 'unsaved edits stashed for after re-login');
  await ctx.close();
}

// ---------------------------------------------------------------- 6. preview window
{
  const { p, s, ctx } = await open();
  await nav(p, 'Hero and stats').click();
  await p.getByLabel(/^Headline( \*)?$/).fill('Preview *headline* check');
  const [popup] = await Promise.all([ctx.waitForEvent('page'), p.locator('#btn-preview').click()]);
  await popup.waitForLoadState('networkidle');
  ok(new URL(popup.url()).search === '?preview=1', 'preview opens /?preview=1');
  ok((await popup.locator('#hero-title').textContent()).includes('Preview headline check'), 'preview shows the saved draft');
  ok(await popup.locator('.preview-ribbon').isVisible(), 'preview ribbon shown');
  ok(s.calls.filter((c) => c.method === 'GET').length >= 2, 'preview read the draft through the API');
  await ctx.close();
}

// ---------------------------------------------------------------- 7. signed out, PKCE redirect to real Cognito, bad callback
{
  const { p, ctx } = await open({ signedIn: false });
  ok(await p.locator('#screen-login').isVisible(), 'signed-out visitor sees the sign-in screen');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/admin-login-1440.png` });
  await Promise.all([p.waitForURL(/amazoncognito\.com/), p.locator('#btn-signin').click()]);
  const u = new URL(p.url());
  ok(u.pathname === '/login' || u.pathname === '/oauth2/authorize', `redirected to Cognito managed login (${u.pathname})`);
  await p.waitForLoadState('networkidle');
  ok(!/error/i.test(u.search) && (await p.locator('input[type="email"], input[name="username"]').count()) > 0, 'Cognito accepted client, redirect URI and scopes (login form shown)');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/cognito-login.png` });
  await ctx.close();

  const { p: p2, ctx: c2 } = await open({ signedIn: false, path: '/admin/?code=abc&state=forged' });
  ok(/could not be verified/.test(await p2.locator('#login-msg').textContent()), 'forged callback state rejected');
  ok(new URL(p2.url()).search === '', 'code removed from the address bar');
  await c2.close();

  const { p: p3, ctx: c3 } = await open({ signedIn: false });
  await Promise.all([p3.waitForURL(/amazoncognito\.com/), p3.locator('#btn-signin').click()]);
  const q = new URL(p3.url()).searchParams;
  const inner = q.get('redirect_uri') ? q : new URLSearchParams(decodeURIComponent(q.toString()));
  ok(/code_challenge_method=S256/.test(p3.url()) || inner.get('code_challenge_method') === 'S256', 'PKCE S256 challenge sent');
  await c3.close();
}

// ---------------------------------------------------------------- 8. mobile
{
  const { p, ctx } = await open({ w: 390 });
  await nav(p, 'FAQ').click();
  await p.locator('.list .item').first().locator('.item__title').click();
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  ok(!overflow, 'no horizontal scroll at 390px');
  ok(await p.locator('#btn-signout-top').isVisible(), 'sign out reachable on mobile');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/admin-faq-390.png`, fullPage: true });
  await nav(p, 'Project and screenshots').click();
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/admin-project-390.png`, fullPage: true });
  ok(p.errs.length === 0, `no console errors: ${JSON.stringify(p.errs)}`);
  await ctx.close();
}

// ---------------------------------------------------------------- pop-up switch
{
  // Content saved before the switch existed has no site.showPopups: it reads as on.
  const had = seed.site.showPopups; delete seed.site.showPopups;
  const { p, s, ctx } = await open();
  const sw = p.getByRole('switch', { name: 'Show pop-up updates' });
  ok(await sw.isChecked(), 'pop-up switch defaults to on when the field is missing');
  await sw.uncheck();
  await p.locator('#btn-save').click();
  await p.waitForFunction(() => document.querySelector('#status-text').textContent === 'Draft saved, not published');
  ok(s.draft.site.showPopups === false, 'turning the switch off saves site.showPopups = false');
  seed.site.showPopups = had;
  await ctx.close();
}

// ---------------------------------------------------------------- suggested text for new sections
{
  // Content from before these sections existed: the editor offers suggested text as unsaved changes.
  const keep = { audience: seed.audience, career: seed.career, week: seed.week };
  delete seed.audience; delete seed.career; delete seed.week;
  const { p, s, ctx } = await open();
  ok((await status(p)) === 'Unsaved changes', 'missing new sections arrive as unsaved suggested text');
  ok(await p.getByText('New sections were filled in with suggested text').isVisible(), 'a toast explains the suggested text');
  await nav(p, 'Audience and career').click();
  ok((await p.locator('#section-title').textContent()) === 'Audience and career', 'section renders: Audience and career');
  await p.locator('#btn-save').click();
  await p.waitForFunction(() => document.querySelector('#status-text').textContent === 'Draft saved, not published');
  ok(s.draft.career.items.length === keep.career.items.length && s.draft.week.items.length === keep.week.items.length && s.draft.audience.forYou.length > 0, 'suggested text saves and passes the API validator');
  ok(p.errs.length === 0, `no console errors: ${JSON.stringify(p.errs)}`);
  Object.assign(seed, keep);
  await ctx.close();
}

await b.close();
