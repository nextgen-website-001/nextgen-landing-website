import { icon } from './icons.js';

// Web fonts load as media="print" (non-blocking) and are switched on here.
document.querySelectorAll('link[data-async-css]').forEach((l) => {
  const on = () => { l.media = 'all'; };
  if (l.sheet) on(); else l.addEventListener('load', on, { once: true });
});

export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// Only allow http(s) and relative URLs into href/src attributes.
export function cleanUrl(u) {
  const s = String(u ?? '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const url = new URL(s);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch { return ''; }
}
export const safeUrl = (u) => esc(cleanUrl(u));

export const isPlaceholderUrl = (u) => !u || /REPLACE_ME/.test(u);

export const visibleSorted = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((i) => i && i.visible !== false)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

export const validVideoId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id);

export const initials = (name) =>
  String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

/* ---------- YouTube facade ---------- */
export function ytFacade(videoId, title, { eager = false } = {}) {
  const t = esc(title || 'Video');
  if (!validVideoId(videoId)) {
    return `<div class="yt yt--empty" role="img" aria-label="${t}: video coming soon">
      <div class="yt__soon">${icon('video')}<span>Video coming soon</span></div></div>`;
  }
  return `<div class="yt" data-yt="${esc(videoId)}" data-title="${t}">
    <img src="https://i.ytimg.com/vi/${esc(videoId)}/hqdefault.jpg" alt="" ${eager ? '' : 'loading="lazy"'} decoding="async" width="480" height="360">
    <button class="yt__play" type="button" aria-label="Play video: ${t}">${icon('play')}</button></div>`;
}

export function initYouTube(root = document) {
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('.yt__play');
    if (!btn) return;
    const box = btn.closest('.yt');
    const id = box.dataset.yt;
    if (!validVideoId(id)) return;
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
    f.title = box.dataset.title || 'YouTube video';
    f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    box.replaceChildren(f);
    box.classList.add('yt--playing');
    f.focus();
  });
}

/* ---------- Scroll reveal ---------- */
let revealObserver;
export function reveal(root = document) {
  const els = root.querySelectorAll('.reveal:not(.in)');
  if (reduceMotion() || !('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('in'));
    return;
  }
  revealObserver ||= new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('in'); revealObserver.unobserve(en.target); }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  els.forEach((el) => revealObserver.observe(el));
}

// Stagger children of a grid
export function stagger(container, step = 70) {
  [...container.children].forEach((c, i) => {
    c.classList.add('reveal');
    c.style.setProperty('--d', `${Math.min(i, 8) * step}ms`);
  });
}

/* ---------- Count-up ---------- */
export function countUp(root = document) {
  const els = root.querySelectorAll('[data-count]');
  const run = (el) => {
    const raw = el.dataset.count;
    const m = raw.match(/^(\D*)(\d[\d,]*)(.*)$/);
    if (!m || reduceMotion()) { el.textContent = raw; return; }
    const [, pre, num, post] = m;
    const target = parseInt(num.replace(/,/g, ''), 10);
    const t0 = performance.now(), dur = 1200;
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const v = Math.round(target * (1 - Math.pow(1 - p, 3)));
      el.textContent = `${pre}${v.toLocaleString('en-IN')}${post}`;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if (!('IntersectionObserver' in window)) return els.forEach(run);
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { run(en.target); io.unobserve(en.target); }
  }), { threshold: 0.6 });
  els.forEach((el) => io.observe(el));
}

/* ---------- Navbar ---------- */
export function initNav() {
  const nav = document.querySelector('.nav');
  if (!nav) return;
  const onScroll = () => nav.classList.toggle('nav--scrolled', scrollY > 8);
  onScroll();
  addEventListener('scroll', onScroll, { passive: true });

  const toggle = nav.querySelector('.nav__toggle');
  const menu = document.getElementById('nav-menu');
  if (!toggle || !menu) return;
  const close = () => { toggle.setAttribute('aria-expanded', 'false'); nav.classList.remove('nav--open'); document.body.classList.remove('no-scroll'); };
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('nav--open', open);
    document.body.classList.toggle('no-scroll', open);
    if (open) menu.querySelector('a')?.focus();
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('nav--open')) { close(); toggle.focus(); } });
  matchMedia('(min-width: 960px)').addEventListener('change', close);
}

/* ---------- Accordion ---------- */
export function initAccordions(root = document) {
  root.querySelectorAll('.acc__btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      btn.closest('.acc__item').classList.toggle('is-open', open);
      document.getElementById(btn.getAttribute('aria-controls'))?.toggleAttribute('inert', !open);
    });
  });
}

export function accordionItem(id, headHtml, bodyHtml, open = false) {
  return `<div class="acc__item${open ? ' is-open' : ''}">
    <h3 class="acc__h"><button class="acc__btn" type="button" aria-expanded="${open}" aria-controls="${id}">
      ${headHtml}<span class="acc__chev">${icon('chevron-down')}</span></button></h3>
    <div class="acc__panel" id="${id}" role="region" ${open ? '' : 'inert'}><div class="acc__inner">${bodyHtml}</div></div>
  </div>`;
}

/* ---------- Lightbox ---------- */
export function initLightbox(items) {
  const box = document.getElementById('lightbox');
  if (!box || !items.length) return;
  const img = box.querySelector('.lb__img');
  const cap = box.querySelector('.lb__cap');
  const count = box.querySelector('.lb__count');
  let i = 0, lastFocus = null;
  const show = (n) => {
    i = (n + items.length) % items.length;
    img.src = items[i].url; img.alt = items[i].caption || `Screenshot ${i + 1}`;
    cap.textContent = items[i].caption || '';
    count.textContent = `${i + 1} / ${items.length}`;
  };
  const open = (n) => {
    lastFocus = document.activeElement; show(n);
    box.hidden = false; document.body.classList.add('no-scroll');
    requestAnimationFrame(() => box.classList.add('is-open'));
    box.querySelector('.lb__close').focus();
  };
  const close = () => {
    box.classList.remove('is-open'); document.body.classList.remove('no-scroll');
    setTimeout(() => { box.hidden = true; }, reduceMotion() ? 0 : 220);
    lastFocus?.focus();
  };
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-lb]');
    if (t) open(Number(t.dataset.lb));
  });
  box.querySelector('.lb__close').addEventListener('click', close);
  box.querySelector('.lb__prev').addEventListener('click', () => show(i - 1));
  box.querySelector('.lb__next').addEventListener('click', () => show(i + 1));
  box.addEventListener('click', (e) => { if (e.target === box || e.target.classList.contains('lb__stage')) close(); });
  addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') show(i - 1);
    else if (e.key === 'ArrowRight') show(i + 1);
    else if (e.key === 'Tab') { // keep focus inside the dialog
      const f = [...box.querySelectorAll('button')];
      const idx = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(idx + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });
}

/* ---------- Shared chrome ---------- */
export function setWhatsAppLinks(site) {
  const community = cleanUrl(site?.whatsappCommunityUrl);
  const chat = cleanUrl(site?.whatsappChatUrl) || community;
  document.querySelectorAll('[data-wa="community"]').forEach((a) => { if (community) a.href = community; });
  document.querySelectorAll('[data-wa="chat"]').forEach((a) => { if (chat) a.href = chat; });
}

export function renderSocial(container, social = {}) {
  if (!container) return;
  const items = [['youtube', 'YouTube'], ['linkedin', 'LinkedIn'], ['instagram', 'Instagram']]
    .filter(([k]) => safeUrl(social[k]))
    .map(([k, label]) => `<a class="social" href="${safeUrl(social[k])}" target="_blank" rel="noopener" aria-label="${label}">${icon(k)}</a>`);
  container.innerHTML = items.join('');
}

export function initFooterYear() {
  document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
}

export function previewRibbon() {
  const r = document.createElement('div');
  r.className = 'preview-ribbon';
  r.setAttribute('role', 'status');
  r.textContent = 'Preview: showing unpublished draft';
  document.body.append(r);
}
