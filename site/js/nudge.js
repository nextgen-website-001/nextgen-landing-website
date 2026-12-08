// Pop-up updates. They only show real, checkable items from content.json:
// - a student story whose LinkedIn profile link is set (visitors can verify it)
// - the next batch, while its start date is still ahead
// - the sample class, once its YouTube video is set
// Never invented names, fake "X just enrolled" events, counters or timers.
import { icon } from './icons.js';
import { esc, cleanUrl, isPlaceholderUrl, visibleSorted, validVideoId, reduceMotion } from './ui.js';

const OFF_KEY = 'ng_popups_off';
const FIRST_DELAY = 9000;
const SHOW_FOR = 7000;
const GAP = 20000;

const isLinkedIn = (u) => {
  const s = cleanUrl(u);
  if (!s || isPlaceholderUrl(s)) return false;
  try { return /(^|\.)linkedin\.com$/.test(new URL(s).hostname) && new URL(s).pathname.length > 4; } catch { return false; }
};

export function buildItems(data, now = Date.now()) {
  const items = [];
  const isOn = (name) => !document.querySelector(`[data-section="${name}"][hidden]`);

  const b = data.batch || {};
  const start = new Date(b.startDate);
  if (b.name && !Number.isNaN(start.getTime()) && start.getTime() > now && isOn('batch')) {
    const date = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(start);
    items.push({ kind: 'batch', icon: 'calendar', href: '#batch', kicker: 'Next batch', title: b.name,
      sub: [`Starts ${date}`, b.timing].filter(Boolean).join(' · ') });
  }

  const stories = visibleSorted(data.testimonials).filter((t) => t.name && isLinkedIn(t.linkedinUrl));
  if (isOn('testimonials')) {
    stories.forEach((t) => items.push({ kind: 'story', icon: 'badge-check', href: '#testimonials',
      kicker: 'Student story · verified on LinkedIn', title: t.name,
      sub: [t.role, t.company].filter(Boolean).join(' at ') || 'Read the story' }));
  }

  const s = data.sampleClass || {};
  if (validVideoId(s.videoId) && isOn('sampleClass')) {
    items.push({ kind: 'sample', icon: 'play', href: '#sample', kicker: 'Free sample class',
      title: s.title || 'Watch a full class', sub: 'A full, unedited class from a previous batch' });
  }

  // Interleave so two stories never show back to back when there is anything else.
  const [batch, sample] = [items.find((i) => i.kind === 'batch'), items.find((i) => i.kind === 'sample')];
  const rest = items.filter((i) => i.kind === 'story');
  return [batch, rest[0], sample, ...rest.slice(1)].filter(Boolean);
}

export function initNudges(data) {
  if ((data.site || {}).showPopups === false) return;
  try { if (sessionStorage.getItem(OFF_KEY)) return; } catch { /* storage blocked: still fine */ }
  if (!matchMedia('(min-width: 900px)').matches) return;
  const items = buildItems(data);
  if (!items.length) return;

  const el = document.createElement('aside');
  el.className = 'nudge';
  el.setAttribute('aria-label', 'Update');
  el.hidden = true;
  el.innerHTML = `<a class="nudge__body" href="#"><span class="nudge__i"></span><span class="nudge__txt"><span class="nudge__k"></span><b></b><span class="nudge__s"></span></span></a>
    <button class="nudge__x" type="button" aria-label="Stop showing these updates">${icon('x')}</button>`;
  document.body.append(el);
  const link = el.querySelector('a');

  let i = 0;
  let timer;
  let held = false; // hovered or focused: stay open
  const instant = reduceMotion();

  const hide = () => {
    if (held) { timer = setTimeout(hide, 1500); return; }
    el.classList.remove('is-on');
    setTimeout(() => { el.hidden = true; }, instant ? 0 : 400);
    if (i < items.length) timer = setTimeout(show, GAP - SHOW_FOR);
  };
  function show() {
    if (document.hidden) { timer = setTimeout(show, 3000); return; }
    const it = items[i++];
    link.href = it.href;
    link.dataset.kind = it.kind;
    el.querySelector('.nudge__i').innerHTML = icon(it.icon);
    el.querySelector('.nudge__k').textContent = it.kicker;
    el.querySelector('b').textContent = it.title;
    el.querySelector('.nudge__s').textContent = it.sub;
    el.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-on')));
    timer = setTimeout(hide, SHOW_FOR);
  }

  for (const [ev, v] of [['pointerenter', true], ['pointerleave', false], ['focusin', true], ['focusout', false]]) {
    el.addEventListener(ev, () => { held = v; });
  }
  el.querySelector('.nudge__x').addEventListener('click', () => {
    clearTimeout(timer);
    el.remove();
    try { sessionStorage.setItem(OFF_KEY, '1'); } catch { /* ignore */ }
  });
  link.addEventListener('click', () => { held = false; clearTimeout(timer); el.classList.remove('is-on'); el.hidden = true; });

  timer = setTimeout(show, FIRST_DELAY);
}
