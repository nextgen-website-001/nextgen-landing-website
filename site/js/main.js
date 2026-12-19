import { icon } from './icons.js';
import { loadContent } from './content.js';
import config from './config.js';
import { initMotion } from './motion.js';
import { initNudges } from './nudge.js';
import {
  esc, safeUrl, cleanUrl, visibleSorted, initials, ytFacade, initYouTube, reveal, stagger, countUp,
  initNav, initAccordions, accordionItem, initLightbox, setWhatsAppLinks, renderSocial,
  initFooterYear, previewRibbon,
} from './ui.js';

const $ = (id) => document.getElementById(id);
const hideSection = (name) => document.querySelector(`[data-section="${name}"]`)?.setAttribute('hidden', '');
const fillIcons = (root = document) => root.querySelectorAll('.i[data-icon]').forEach((el) => {
  if (!el.firstElementChild) el.innerHTML = icon(el.dataset.icon);
});

// Tools taught in the core syllabus (RouteGo Project Planning.xlsx).
const TOOLS = [
  ['Linux', 'terminal'], ['AWS', 'cloud'], ['Docker', 'box'], ['Kubernetes', 'hexagon'], ['Helm', 'layers'],
  ['Terraform', 'layers'], ['GitHub Actions', 'github'], ['Jenkins', 'wrench'], ['Argo CD', 'git-branch'],
  ['Ansible', 'workflow'], ['Python', 'code'], ['SonarQube', 'shield-check'], ['Trivy', 'shield-check'],
  ['Prometheus', 'gauge'], ['Grafana', 'chart-line'], ['OpenTelemetry', 'activity'],
];

const IST = 'Asia/Kolkata';
const fmtDate = (d) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: IST }).format(d);
const fmtShort = (d) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: IST }).format(d);
const parseDate = (s) => { const d = new Date(s); return Number.isNaN(d.getTime()) ? null : d; };

// "*word*" in the headline becomes gradient text (keep it to 1-2 words).
const headline = (s) => esc(s).replace(/\*(.+?)\*/g, '<span class="grad">$1</span>');

/* ---------- Sections ---------- */
// The bar's space is reserved in HTML so it never shifts the page; we only fill
// in the text, or remove it if disabled / dismissed for this exact text.
function renderAnnouncement(a) {
  const bar = $('announce');
  let dismissed = null;
  try { dismissed = localStorage.getItem('ng_ann_dismissed'); } catch { /* storage blocked */ }
  if (!a?.enabled || !a.text || dismissed === a.text) { bar.hidden = true; return; }
  document.documentElement.classList.remove('ann-dismissed'); // new text: show again
  $('announce-text').textContent = a.text;
  bar.querySelector('.announce__close').addEventListener('click', () => {
    bar.hidden = true;
    try { localStorage.setItem('ng_ann_dismissed', a.text); } catch { /* ignore */ }
  });
}

function renderHero(hero = {}, stats = [], batch = {}, trainer = {}) {
  if (hero.headline) $('hero-title').innerHTML = headline(hero.headline);
  if (hero.subheadline) $('hero-sub').textContent = hero.subheadline;

  const start = parseDate(batch.startDate);
  const pill = $('hero-pill');
  if (start && start > new Date()) {
    $('hero-pill-text').textContent = `Next batch starts ${fmtShort(start)}`;
    pill.classList.remove('is-pending');
  } else {
    pill.hidden = true;
  }

  const img = cleanUrl(hero.trainerImage || trainer.photo);
  const ti = $('hero-trainer-img');
  if (img) { ti.src = img; ti.alt = ''; } else ti.closest('figure').hidden = true;
  if (trainer.name) $('hero-trainer-name').textContent = trainer.name;
  if (trainer.role) $('hero-trainer-role').textContent = trainer.role;

  const list = visibleSorted(stats).filter((s) => s.label && s.value);
  const dl = $('hero-stats');
  if (!list.length) { dl.hidden = true; return; }
  dl.style.setProperty('--cols', Math.min(list.length, 4));
  dl.innerHTML = list.map((s) => `<div><dt>${esc(s.label)}</dt><dd data-count="${esc(s.value)}">${esc(s.value)}</dd></div>`).join('');
}

function renderMarquee() {
  const chip = ([name, ic], hidden) => `<li class="chip"${hidden ? ' aria-hidden="true"' : ''}><span class="chip__i">${icon(ic)}</span>${esc(name)}</li>`;
  $('marquee').innerHTML = TOOLS.map((t) => chip(t, false)).join('') + TOOLS.map((t) => chip(t, true)).join('');
}

function renderComparison(c) {
  const probs = visibleSorted(c?.problems), sols = visibleSorted(c?.solutions);
  if (!probs.length && !sols.length) return hideSection('comparison');
  $('compare-problems').innerHTML = probs.map((p) => `<li>${icon('circle-x')}<span>${esc(p.text)}</span></li>`).join('');
  $('compare-solutions').innerHTML = sols.map((p) => `<li>${icon('circle-check')}<span>${esc(p.text)}</span></li>`).join('');
}

function renderAudience(a) {
  const yes = visibleSorted(a?.forYou).filter((i) => i.text), no = visibleSorted(a?.notForYou).filter((i) => i.text);
  if (!yes.length && !no.length) return hideSection('audience');
  $('aud-yes').innerHTML = yes.map((p) => `<li>${icon('check')}<span>${esc(p.text)}</span></li>`).join('');
  $('aud-no').innerHTML = no.map((p) => `<li>${icon('x')}<span>${esc(p.text)}</span></li>`).join('');
  if (!yes.length) $('aud-yes').closest('.fit__col').hidden = true;
  if (!no.length) $('aud-no').closest('.fit__col').hidden = true;
}

function renderCareer(c) {
  const items = visibleSorted(c?.items).filter((i) => i.title);
  if (!items.length) return hideSection('career');
  $('career-intro').textContent = c.intro || '';
  $('career-list').innerHTML = items.map((i) => `<li class="card career__card"><span class="career__i">${icon(i.icon || 'check')}</span>
      <h3>${esc(i.title)}</h3><p>${esc(i.text || '')}</p></li>`).join('');
  stagger($('career-list'), 60);
  const note = $('career-note');
  if (c.note) note.lastElementChild.textContent = c.note; else note.hidden = true;
}

function renderWeek(w) {
  const items = visibleSorted(w?.items).filter((i) => i.title);
  if (!items.length) return hideSection('week');
  const ol = $('week-list');
  ol.style.setProperty('--n', Math.min(items.length, 7));
  ol.innerHTML = items.map((i) => `<li class="week__item"><span class="week__dot" aria-hidden="true"></span>
      <span class="week__day">${esc(i.day || '')}</span><h3>${esc(i.title)}</h3><p>${esc(i.text || '')}</p></li>`).join('');
  stagger(ol, 90);
}

function renderFeatures(features) {
  const list = visibleSorted(features);
  if (!list.length) return hideSection('features');
  const bento = $('bento');
  bento.innerHTML = list.map((f, i) => {
    // Odd counts leave a gap in the 2-column tablet grid; stretch the last card.
    const cls = i === 0 ? 'card--hero' : (i === list.length - 1 && list.length % 2 === 0 ? 'card--full' : '');
    const extra = i === 0 ? `<div class="mini-flow" aria-hidden="true">
        <div class="mini-arch"><span>${icon('git-branch')}Git</span><span>${icon('workflow')}CI/CD</span><span>${icon('hexagon')}EKS</span><span>${icon('chart-line')}Grafana</span></div>
        <ul class="mini-log">
          <li><span class="lv"></span><time>19:02</time><span>deploy v2.4.1 rolled out, 6/6 pods ready</span></li>
          <li><span class="lv lv--warn"></span><time>19:14</time><span>alert: booking p95 latency above 400 ms</span></li>
          <li><span class="lv"></span><time>19:28</time><span>incident #12 resolved, postmortem drafted</span></li>
        </ul></div>` : '';
    return `<article class="card ${cls}"><span class="bento__icon">${icon(f.icon)}</span>
      <div><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p></div>${extra}</article>`;
  }).join('');
  stagger(bento);
}

function renderProject(p) {
  if (!p) return hideSection('project');
  if (p.title) $('project-title').textContent = p.title;
  $('project-desc').textContent = p.description || '';
  const hl = visibleSorted(p.highlights).filter((h) => h.title);
  $('highlights').innerHTML = hl.map((h) => `<li class="hl"><span class="hl__i">${icon('check')}</span><div><h4>${esc(h.title)}</h4><p>${esc(h.text || '')}</p></div></li>`).join('');
  if (!hl.length) { $('highlights').hidden = true; $('highlights-title').hidden = true; }
  else stagger($('highlights'), 60);
  const arch = cleanUrl(p.architectureImage);
  if (arch) $('arch-img').src = arch; else $('arch-btn').closest('figure').hidden = true;
  $('demo-video').innerHTML = ytFacade(p.demoVideoId, `${p.title || 'Project'} demo`);

  const shots = visibleSorted(p.screenshots).filter((s) => cleanUrl(s.url));
  const items = [];
  if (arch) items.push({ url: arch, caption: 'Architecture diagram' });
  const offset = items.length;
  items.push(...shots.map((s) => ({ url: cleanUrl(s.url), caption: s.caption })));
  if (arch) $('arch-btn').dataset.lb = '0';

  const ul = $('shots');
  if (!shots.length) { ul.hidden = true; document.querySelector('.shots__title').hidden = true; }
  ul.innerHTML = shots.map((s, i) => `<li><button class="shot" type="button" data-lb="${i + offset}" aria-label="Enlarge screenshot: ${esc(s.caption || `Screenshot ${i + 1}`)}">
      <img src="${safeUrl(s.url)}" alt="" loading="lazy" decoding="async" width="1280" height="720"><span>${esc(s.caption || '')}</span></button></li>`).join('');
  stagger(ul);
  initLightbox(items);
}

let countdownTimer;
function renderBatch(b) {
  if (!b || !b.name) return hideSection('batch');
  $('batch-name').textContent = b.name;
  const start = parseDate(b.startDate);
  const facts = [
    ['calendar', 'Start date', start ? fmtDate(start) : ''],
    ['clock', 'Days and timing', [b.days, b.timing].filter(Boolean).join(' · ')],
    ['book-open', 'Duration', b.durationWeeks ? `${b.durationWeeks} weeks` : ''],
    ['monitor', 'Mode', b.mode],
    ['users', 'Batch size', b.seatsTotal ? `Capped at ${Number(b.seatsTotal)} students` : ''],
  ].filter(([, , v]) => v !== undefined && v !== null && String(v).trim() !== '');
  $('batch-facts').innerHTML = facts.map(([ic, k, v]) => `<li><span class="fi">${icon(ic)}</span><div><span class="facts__k">${esc(k)}</span><span class="facts__v">${esc(v)}</span></div></li>`).join('');

  // Fee card: the price, the payment plan and the refund policy in one place.
  const fee = String(b.fee || '').trim(), emi = String(b.emi || '').trim(), refund = String(b.refundPolicy || '').trim();
  if (fee) {
    $('price').hidden = false;
    $('price-fee').textContent = fee;
    if (emi) { $('price-emi').hidden = false; $('price-emi').textContent = emi; }
  }
  if (refund) { $('refund').hidden = false; $('refund').lastElementChild.textContent = refund; }

  const inc = (b.includes || []).filter(Boolean);
  $('batch-includes').innerHTML = inc.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('');
  if (!inc.length) $('batch-includes').previousElementSibling.hidden = true;

  // Countdown only when the start date is genuinely in the future; hides itself once it passes.
  const cd = $('countdown');
  const tick = () => {
    const ms = start ? start.getTime() - Date.now() : -1;
    if (ms <= 0) { cd.hidden = true; clearInterval(countdownTimer); return; }
    cd.hidden = false;
    const m = Math.floor(ms / 60000);
    cd.querySelector('[data-cd="d"]').textContent = Math.floor(m / 1440);
    cd.querySelector('[data-cd="h"]').textContent = Math.floor((m % 1440) / 60);
    cd.querySelector('[data-cd="m"]').textContent = m % 60;
  };
  tick();
  countdownTimer = setInterval(tick, 30000);
}

function renderCurriculum(list) {
  const mods = visibleSorted(list);
  if (!mods.length) return hideSection('curriculum');
  $('curriculum-list').innerHTML = mods.map((m, i) => {
    const topics = (m.topics || []).filter(Boolean);
    const head = `<span class="acc__num">M${esc(m.module || String(i + 1).padStart(2, '0'))}</span><span class="acc__title">${esc(m.title)}</span><span class="acc__count">${topics.length} ${topics.length === 1 ? 'session' : 'sessions'}</span>`;
    const intro = (m.outcome || m.milestone) ? `<div class="mod-intro">
        ${m.outcome ? `<p class="mod-out">${esc(m.outcome)}</p>` : ''}
        ${m.milestone ? `<p class="mod-ms"><span class="mod-ms__tag">RouteGo milestone</span>${esc(m.milestone)}</p>` : ''}</div>` : '';
    const body = `${intro}<ul class="topics">${topics.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul>`;
    return accordionItem(`mod-${i}`, head, body, i === 0);
  }).join('');
}

function renderSample(s) {
  if (!s || (!s.title && !s.videoId)) return hideSection('sampleClass');
  $('sample-name').textContent = s.title || '';
  $('sample-desc').textContent = s.description || '';
  $('sample-video').innerHTML = ytFacade(s.videoId, s.title || 'Sample class');
}

function renderTrainer(t, social) {
  if (!t || !t.name) return hideSection('trainer');
  $('trainer-title').textContent = t.name;
  $('trainer-role').textContent = t.role || '';
  $('trainer-bio').textContent = t.bio || '';
  const img = $('trainer-photo');
  if (cleanUrl(t.photo)) { img.src = cleanUrl(t.photo); img.alt = `Photo of ${t.name}`; } else img.parentElement.hidden = true;
  const certs = visibleSorted(t.certifications).filter((c) => c.name);
  $('trainer-certs').innerHTML = certs.map((c) => cleanUrl(c.url)
    ? `<li><a class="cert" href="${safeUrl(c.url)}" target="_blank" rel="noopener">${icon('award')}${esc(c.name)}${icon('external-link')}<span class="sr">(opens Credly)</span></a></li>`
    : `<li><span class="cert">${icon('award')}${esc(c.name)}</span></li>`).join('');
  if (!certs.length) $('trainer-certs').previousElementSibling.hidden = true;
  renderSocial($('trainer-social'), social);
}

function personHtml(t) {
  const meta = [t.role, t.company].filter(Boolean).map(esc).join(' · ');
  const avatar = cleanUrl(t.photo)
    ? `<img class="avatar" src="${safeUrl(t.photo)}" alt="" loading="lazy" width="44" height="44">`
    : `<span class="avatar" aria-hidden="true">${esc(initials(t.name))}</span>`;
  const li = cleanUrl(t.linkedinUrl)
    ? `<a class="verified" href="${safeUrl(t.linkedinUrl)}" target="_blank" rel="noopener">${icon('badge-check')}Verified on LinkedIn</a>` : '';
  return `<div class="person">${avatar}<div><b>${esc(t.name)}</b><span>${meta}</span>${li}</div></div>`;
}

function renderTestimonials(list) {
  const all = visibleSorted(list);
  if (!all.length) return hideSection('testimonials');
  const vids = all.filter((t) => t.videoId);
  const texts = all.filter((t) => !t.videoId && t.text);
  const tv = $('t-videos');
  tv.classList.toggle('three', vids.length >= 3);
  tv.innerHTML = vids.map((t) => `<figure class="card tvideo">${ytFacade(t.videoId, `Video testimonial from ${t.name}`)}<figcaption>${personHtml(t)}</figcaption></figure>`).join('');
  if (!vids.length) tv.hidden = true;
  const ul = $('t-cards');
  ul.innerHTML = texts.map((t) => `<li><figure class="card tcard"><span class="tcard__q">${icon('quote')}</span>
      <blockquote>${esc(t.text)}</blockquote><figcaption>${personHtml(t)}</figcaption></figure></li>`).join('');
  if (!texts.length) ul.closest('.carousel').hidden = true;
  stagger(tv); stagger(ul);
  document.querySelectorAll('[data-scroll]').forEach((b) => b.addEventListener('click', () => {
    const card = ul.querySelector('li');
    ul.scrollBy({ left: Number(b.dataset.scroll) * (card ? card.offsetWidth + 16 : 300), behavior: 'smooth' });
  }));
}

function renderFaq(list) {
  const items = visibleSorted(list).filter((f) => f.q && f.a);
  if (!items.length) return hideSection('faq');
  $('faq-list').innerHTML = items.map((f, i) => accordionItem(`faq-${i}`, `<span class="acc__title">${esc(f.q)}</span>`, `<p>${esc(f.a)}</p>`, i === 0)).join('');
}

/* ---------- Mobile action bar ---------- */
// Phones only: appears once the hero buttons scroll away, hides again over the
// sections that already have the same buttons, so there is never a duplicate.
function initMobileBar() {
  const bar = $('mbar');
  if (!bar || !('IntersectionObserver' in window)) return;
  const watch = [document.querySelector('.hero__ctas'), $('community'), document.querySelector('.cta-band'), document.querySelector('.footer')].filter(Boolean);
  const seen = new Set();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)));
    const on = seen.size === 0;
    bar.classList.toggle('is-on', on);
    document.body.classList.toggle('mbar-on', on);
  });
  watch.forEach((el) => io.observe(el));
}

/* ---------- Boot ---------- */
async function boot() {
  initNav();
  initYouTube();
  initFooterYear();
  fillIcons();
  setWhatsAppLinks({ whatsappChatUrl: config.fallbackWhatsappUrl });
  renderMarquee();

  let data, preview;
  try {
    ({ data, preview } = await loadContent());
  } catch (err) {
    console.warn('Content failed to load:', err.message);
    document.body.classList.add('content-failed');
    $('announce').hidden = true;
    $('load-error').hidden = false;
    document.body.classList.add('ready');
    reveal();
    return;
  }
  if (preview) previewRibbon();

  const site = data.site || {};
  setWhatsAppLinks(site);
  if (site.tagline) $('footer-tagline').textContent = site.tagline;
  renderSocial($('footer-social'), site.social);

  const steps = [
    () => renderAnnouncement(data.announcement),
    () => renderHero(data.hero, data.stats, data.batch, data.trainer),
    () => renderComparison(data.comparison),
    () => renderAudience(data.audience),
    () => renderFeatures(data.features),
    () => renderProject(data.project),
    () => renderCareer(data.career),
    () => renderBatch(data.batch),
    () => renderWeek(data.week),
    () => renderCurriculum(data.curriculum),
    () => renderSample(data.sampleClass),
    () => renderTrainer(data.trainer, site.social),
    () => renderTestimonials(data.testimonials),
    () => renderFaq(data.faq),
  ];
  // One bad section must not take down the page.
  for (const s of steps) { try { s(); } catch (e) { console.warn('Section render failed:', e); } }

  fillIcons();
  initAccordions();
  document.body.classList.add('ready');
  reveal();
  countUp();
  initMotion();
  initMobileBar();
  try { initNudges(data); } catch (e) { console.warn('Pop-ups failed:', e); }
}

boot();
