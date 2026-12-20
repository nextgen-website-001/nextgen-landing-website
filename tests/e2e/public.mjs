// Public site end-to-end checks (trust rules, accessibility, fallbacks).
// Usage: BASE_URL=http://localhost:3000 node tests/e2e/public.mjs
// Each check pins the content it needs, so it works against any deployed content.
import { chromium } from 'playwright';
import { starterFor } from '../../site/admin/js/starter.js';
const B = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const seed = await (await fetch(B + '/content/content.json')).json();
// Deployed content may predate the newer sections: use the suggested text for those.
for (const k of ['audience', 'career', 'week']) seed[k] ??= starterFor(k);
const future = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 19) + '+05:30';
// Baseline every page starts from: a batch in the future with a 30-seat cap and no fee.
const base = (d) => { d.batch.startDate = future; d.batch.seatsTotal = 30; d.batch.fee = ''; d.announcement = { enabled: true, text: 'Test announcement' }; return d; };
async function page(opts = {}, mutate) {
  const ctx = await b.newContext({ viewport: { width: opts.w || 1280, height: 900 }, reducedMotion: opts.rm || 'no-preference' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.route('**/content/content.json', r => mutate === 'fail' ? r.fulfill({ status: 500, body: '' }) : r.fulfill({ json: (mutate || ((d) => d))(base(structuredClone(seed))) }));
  await p.goto(B + (opts.path || '/'), { waitUntil: 'networkidle' });
  p.errs = errs; return p;
}
// 1. Lightbox
let p = await page();
await p.click('.shot >> nth=1'); await p.waitForTimeout(300);
ok(await p.isVisible('#lightbox'), 'lightbox opens on screenshot click');
const c1 = await p.textContent('.lb__count'); await p.keyboard.press('ArrowRight'); const c2 = await p.textContent('.lb__count');
ok(c1 !== c2, `arrow key navigates (${c1} -> ${c2})`);
await p.keyboard.press('Escape'); await p.waitForTimeout(300);
ok(!(await p.isVisible('#lightbox')), 'ESC closes lightbox');
// 2. Accordion
const btn = p.locator('#curriculum-list .acc__btn').nth(2);
await btn.focus(); await p.keyboard.press('Enter');
ok(await btn.getAttribute('aria-expanded') === 'true', 'accordion opens via keyboard');
// 3. Trust: countdown visible for future date, seats shown as fact
ok(await p.isVisible('#countdown'), 'countdown shown for future start date');
ok((await p.textContent('#batch-facts')).includes('Capped at 30 students'), 'seat cap shown as plain fact');
ok(!(await p.textContent('#batch-facts')).includes('Fee') && (await p.textContent('#price')).includes('Shared on enquiry'), 'fee card says "Shared on enquiry"');
ok(p.errs.length === 0, 'no console errors: ' + JSON.stringify(p.errs));
// 4. Past start date -> no countdown/pill; seatsTotal unset -> hidden; stat hidden individually
p = await page({}, d => { d.batch.startDate = '2020-01-01T10:00:00+05:30'; d.batch.seatsTotal = null; d.batch.fee = '₹25,000'; d.stats[1].visible = false; return d; });
ok(!(await p.isVisible('#countdown')), 'countdown hidden once start date passed');
ok(!(await p.isVisible('#hero-pill')), 'hero "next batch" pill hidden once date passed');
ok(!(await p.textContent('#batch-facts')).includes('Capped'), 'seat cap hidden when seatsTotal unset');
ok(!(await p.textContent('body')).includes('₹25,000'), 'the fee is never published, even if one is saved');
const shown = seed.stats.filter((x, i) => i !== 1 && x.visible !== false && x.label && x.value).length;
ok((await p.locator('#hero-stats > div').count()) === shown, 'hidden stat not rendered');
// 5. Fallback when content.json fails
p = await page({}, 'fail');
ok(await p.isVisible('#load-error'), 'fallback message shown when content.json fails');
ok(await p.isVisible('.wa-float'), 'floating WhatsApp still shown on failure');
// 6. Mobile menu
p = await page({ w: 390 });
await p.click('.nav__toggle'); await p.waitForTimeout(300);
ok(await p.isVisible('#nav-menu a[href="#faq"]'), 'mobile menu opens');
await p.keyboard.press('Escape'); await p.waitForTimeout(300);
ok(!(await p.isVisible('#nav-menu a[href="#faq"]')), 'mobile menu closes on ESC');
// 7. YouTube facade with a real ID
p = await page({}, d => { d.project.demoVideoId = 'M7lc1UVf-VE'; return d; });
ok(await p.isVisible('#demo-video .yt__play'), 'facade shows play button for valid ID');
ok((await p.getAttribute('#demo-video img', 'src')).includes('i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg'), 'facade uses ytimg thumbnail');
await p.click('#demo-video .yt__play');
ok((await p.getAttribute('#demo-video iframe', 'src')).startsWith('https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?autoplay=1&rel=0'), 'click swaps in youtube-nocookie iframe');
// 8. XSS: content strings are escaped
p = await page({}, d => { d.faq[0].q = '<img src=x onerror="window.__x=1">'; d.site.social.youtube = 'javascript:alert(1)'; return d; });
ok(!(await p.evaluate(() => window.__x)), 'HTML in content is escaped');
ok((await p.locator('a[href^="javascript"]').count()) === 0, 'javascript: URLs dropped');
// 9. Reduced motion: marquee static, content visible
p = await page({ rm: 'reduce' });
ok((await p.evaluate(() => getComputedStyle(document.querySelector('.marquee__track')).animationName)) === 'none', 'reduced motion disables marquee');
ok((await p.evaluate(() => getComputedStyle(document.querySelector('.bento .card')).opacity)) === '1', 'reduced motion shows content without reveal');
// 10. Videos filter
p = await page({ path: '/videos.html' });
const k8s = seed.videos.filter((v) => v.visible !== false && v.category === 'Kubernetes').length;
await p.click('[data-cat="Kubernetes"]');
ok((await p.locator('.vcard').count()) === k8s, `videos filter by category (${k8s} Kubernetes)`);
// 11. Announcement dismiss persists
p = await page();
await p.click('.announce__close'); await p.reload({ waitUntil: 'networkidle' });
ok(!(await p.isVisible('#announce')), 'announcement dismissal persists');
// 12. Pop-up updates: real items only, fake clock so timers run instantly
async function clockPage(opts = {}, mutate) {
  const ctx = await b.newContext({ viewport: { width: opts.w || 1280, height: 900 }, reducedMotion: opts.rm || 'no-preference' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.clock.install();
  await p.route('**/content/content.json', r => r.fulfill({ json: (mutate || ((d) => d))(base(structuredClone(seed))) }));
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  p.errs = errs; return p;
}
// Collect every pop-up shown over `ms` of page time.
async function popups(p, ms = 120000) {
  const seen = [];
  for (let t = 0; t < ms; t += 1000) {
    await p.clock.runFor(1000);
    const txt = await p.evaluate(() => { const n = document.querySelector('.nudge.is-on'); return n && !n.hidden ? n.textContent.trim().replace(/\s+/g, ' ') : null; });
    if (txt && seen[seen.length - 1] !== txt) seen.push(txt);
  }
  return seen;
}
const realLi = (d) => { d.testimonials[0].linkedinUrl = 'https://www.linkedin.com/in/real-student-123'; d.testimonials[0].visible = true; d.sampleClass.videoId = 'M7lc1UVf-VE'; return d; };
p = await clockPage();
let seen = await popups(p);
ok(seen.length === 1 && seen[0].startsWith('Next batch'), `placeholder links and videos never pop up; only the batch does (${JSON.stringify(seen)})`);
ok(seen.every((s) => !/enrolled|joined|just/i.test(s)), 'no enrollment-style claims in pop-ups');
p = await clockPage({}, realLi);
seen = await popups(p);
const story = seed.testimonials[0].name;
ok(seen.some((s) => s.includes('verified on LinkedIn') && s.includes(story)), `story with a real LinkedIn link pops up (${story})`);
ok(seen.some((s) => s.startsWith('Free sample class')), 'sample class pops up once its video is set');
ok(seen.length === new Set(seen).size, 'each item shows at most once per visit');
await p.close();
p = await clockPage({}, (d) => { d.batch.startDate = '2020-01-01T19:00:00+05:30'; return d; });
seen = await popups(p, 60000);
ok(seen.length === 0, 'past batch and no real items: no pop-up at all');
p = await clockPage({}, (d) => { realLi(d); d.site.showPopups = false; return d; });
ok((await popups(p, 30000)).length === 0, 'admin switch site.showPopups=false turns pop-ups off');
p = await clockPage({ w: 390 }, realLi);
ok((await popups(p, 30000)).length === 0, 'no pop-ups on phones');
p = await clockPage({}, realLi);
await p.clock.runFor(10000);
await p.click('.nudge__x');
ok((await p.locator('.nudge').count()) === 0, 'dismiss removes the pop-up');
await p.reload({ waitUntil: 'networkidle' });
ok((await popups(p, 40000)).length === 0, 'dismissal holds for the session');
ok(p.errs.length === 0, `no page errors with pop-ups (${p.errs.join(' | ')})`);
// 13. Motion: live dashboard and log, off with reduced motion
p = await clockPage({}, realLi);
const build0 = await p.textContent('.dash__pipe .dash__head b');
await p.clock.runFor(12000);
ok(await p.evaluate(() => document.querySelector('.hero .dash').classList.contains('is-live')), 'hero dashboard animates');
ok((await p.textContent('.dash__pipe .dash__head b')) !== build0, 'pipeline run number advances');
ok((await p.locator('.mini-log li').count()) === 3, 'incident log keeps three lines while it rolls');
ok(p.errs.length === 0, `no page errors from motion (${p.errs.join(' | ')})`);
p = await clockPage({ rm: 'reduce' }, realLi);
await p.clock.runFor(12000);
ok(!(await p.evaluate(() => document.querySelector('.hero .dash').classList.contains('is-live'))) && (await p.locator('.rail').count()) === 0, 'reduced motion: no dashboard loop, no rail');
// 14. Who it's for, career support, a week in the course, enquiry card
p = await page({}, d => { d.batch.refundPolicy = 'Full refund in the first 2 weeks'; return d; });
ok((await p.locator('#aud-yes li').count()) === seed.audience.forYou.length && (await p.locator('#aud-no li').count()) === seed.audience.notForYou.length, 'who-it-is-for lists render');
ok((await p.locator('#career-list li').count()) === seed.career.items.length && (await p.textContent('#career-note')).includes(seed.career.note), 'career support cards and note render');
ok((await p.locator('#week-list li').count()) === seed.week.items.length, 'week timeline renders');
ok((await p.textContent('#refund')).includes('Full refund'), 'refund policy shown');
ok((await p.getAttribute('#batch .batch__side a[data-wa="chat"]', 'href')) === seed.site.whatsappChatUrl && (await p.textContent('#batch .batch__side a[data-wa="chat"]')).includes('Send an enquiry'), 'batch card leads to a WhatsApp enquiry');
ok((await p.locator('#nav-menu a[href="#batch"]').count()) === 1, 'nav links to batch details');
p = await page({}, d => { delete d.audience; delete d.career; delete d.week; delete d.batch.refundPolicy; return d; });
ok(await p.evaluate(() => ['audience', 'career', 'week'].every((n) => document.querySelector(`[data-section="${n}"]`).hidden)), 'content without the new sections hides them (older content still works)');
ok(!(await p.isVisible('#refund')) && p.errs.length === 0, `no refund box or errors without the new fields (${p.errs.join(' | ')})`);
p = await page({}, d => { d.career.items[0].title = '<img src=x onerror="window.__y=1">'; d.audience.forYou[0].text = '<b>x</b>'; return d; });
ok(!(await p.evaluate(() => window.__y)) && (await p.textContent('#aud-yes li')).includes('<b>x</b>'), 'new sections escape HTML');
// 15. Mobile action bar
p = await page({ w: 390 });
const barOn = () => p.evaluate(() => getComputedStyle(document.getElementById('mbar')).visibility === 'visible');
await p.waitForTimeout(400);
ok(!(await barOn()), 'mobile bar hidden while the hero buttons are on screen');
await p.evaluate(() => document.getElementById('batch').scrollIntoView({ behavior: 'instant' })); await p.waitForTimeout(600);
ok(await barOn(), 'mobile bar appears after scrolling past the hero');
ok(!(await p.isVisible('.wa-float')), 'floating WhatsApp button steps aside for the bar');
ok((await p.getAttribute('#mbar [data-wa="chat"]', 'href')) === seed.site.whatsappChatUrl, 'mobile bar "Enquire now" opens the WhatsApp chat');
await p.evaluate(() => document.getElementById('community').scrollIntoView({ behavior: 'instant' })); await p.waitForTimeout(600);
ok(!(await barOn()), 'mobile bar hides over the community section (no duplicate buttons)');
p = await page({ w: 1280 });
await p.evaluate(() => document.getElementById('batch').scrollIntoView({ behavior: 'instant' })); await p.waitForTimeout(400);
ok((await p.evaluate(() => getComputedStyle(document.getElementById('mbar')).display)) === 'none', 'no mobile bar on desktop');
await b.close();
