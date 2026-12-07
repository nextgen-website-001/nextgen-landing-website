// Public site end-to-end checks (trust rules, accessibility, fallbacks).
// Usage: BASE_URL=http://localhost:3000 node tests/e2e/public.mjs
// Each check pins the content it needs, so it works against any deployed content.
import { chromium } from 'playwright';
const B = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const seed = await (await fetch(B + '/content/content.json')).json();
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
ok(!(await p.textContent('#batch-facts')).includes('Fee'), 'empty fee hidden');
ok(p.errs.length === 0, 'no console errors: ' + JSON.stringify(p.errs));
// 4. Past start date -> no countdown/pill; seatsTotal unset -> hidden; stat hidden individually
p = await page({}, d => { d.batch.startDate = '2020-01-01T10:00:00+05:30'; d.batch.seatsTotal = null; d.batch.fee = '₹25,000'; d.stats[1].visible = false; return d; });
ok(!(await p.isVisible('#countdown')), 'countdown hidden once start date passed');
ok(!(await p.isVisible('#hero-pill')), 'hero "next batch" pill hidden once date passed');
ok(!(await p.textContent('#batch-facts')).includes('Capped'), 'seat cap hidden when seatsTotal unset');
ok((await p.textContent('#batch-facts')).includes('₹25,000'), 'fee shown when set');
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
await b.close();
