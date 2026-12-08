// Decorative motion for the landing page. Everything here is progressive:
// the static HTML already shows the finished state, so with reduced motion,
// no JS or an error, nothing is lost. Animations use transform and opacity
// only, and loops pause while off-screen or when the tab is hidden.
import { reduceMotion } from './ui.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A loop that only advances while its element is on screen and the tab is visible.
function visibleGate(el) {
  let onScreen = false;
  let wake = null;
  const ok = () => onScreen && !document.hidden;
  const poke = () => { if (ok() && wake) { wake(); wake = null; } };
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; poke(); }, { threshold: 0.15 }).observe(el);
  document.addEventListener('visibilitychange', poke);
  return () => (ok() ? Promise.resolve() : new Promise((r) => { wake = r; }));
}

/* ---------- Hero dashboard: a pipeline run, a rollout, a metric update ---------- */
function heroDash() {
  const dash = document.querySelector('.hero .dash');
  if (!dash) return;
  const steps = [...dash.querySelectorAll('.steps li')];
  const times = ['38s', '1m 12s', '22s', '41s', '1m 05s'];
  const bar = dash.querySelector('.bar');
  const build = dash.querySelector('.dash__pipe .dash__head b');
  const pod = dash.querySelector('.dash__pods tr:last-child');
  const lat = dash.querySelector('.dash__metric b');
  const [area, line] = dash.querySelectorAll('.spark path');
  const toast = document.querySelector('.hero__visual .toast');
  const toastVer = toast?.querySelector('b');
  if (!steps.length || !bar || !pod) return;

  const setStep = (li, state, i) => {
    li.className = state === 'ok' ? '' : state;
    li.firstElementChild.className = state === 'ok' ? 'ok' : state === 'run' ? 'spin' : 'pend';
    li.querySelector('em').textContent = state === 'ok' ? times[i] || '' : state === 'run' ? 'running' : 'queued';
  };
  const setBar = (p) => bar.style.setProperty('--p', p.toFixed(3));
  const setPod = (dot, status, ready) => {
    pod.cells[1].innerHTML = `<span class="${dot}"></span>${status}`;
    pod.cells[2].textContent = ready;
  };

  // Sparkline: a gentle random walk that scrolls left one point per run.
  let ys = [42, 38, 40, 30, 34, 26, 30, 20, 24, 16, 22, 14, 18];
  const draw = () => {
    const pts = ys.map((y, i) => `${i ? 'L' : 'M'}${Math.round((i * 220) / (ys.length - 1))} ${y}`).join(' ');
    line?.setAttribute('d', pts);
    area?.setAttribute('d', `${pts} L220 60 L0 60Z`);
    if (lat) lat.textContent = `${Math.round(120 + (60 - ys[ys.length - 1]) * 1.5)} ms`;
  };

  let run = Number(build?.textContent.replace(/\D/g, '')) || 248;
  let patch = 1;
  const gate = visibleGate(dash);
  dash.classList.add('is-live');

  (async () => {
    for (;;) {
      await gate();
      run += 1; patch += 1;
      if (build) build.textContent = `#${run}`;
      steps.forEach((li, i) => setStep(li, 'wait', i));
      setBar(0.04);
      setPod('dot-new', 'Pending', '0/2');
      await sleep(900);

      for (let i = 0; i < steps.length; i++) {
        await gate();
        setStep(steps[i], 'run', i);
        setBar((i + 0.5) / steps.length);
        if (i === steps.length - 1) {
          setPod('dot-new', 'Creating', '0/2'); await sleep(1100);
          setPod('dot-new', 'Running', '1/2'); await sleep(900);
          setPod('dot-ok', 'Running', '2/2'); await sleep(500);
        } else {
          await sleep(750 + Math.random() * 500);
        }
        setStep(steps[i], 'ok', i);
        setBar((i + 1) / steps.length);
      }

      const last = ys[ys.length - 1];
      ys = [...ys.slice(1), Math.max(10, Math.min(46, last + Math.round((Math.random() - 0.55) * 14)))];
      draw();
      if (toast && toastVer) {
        toastVer.textContent = `v2.4.${patch}`;
        toast.classList.remove('is-new'); void toast.offsetWidth; toast.classList.add('is-new');
      }
      await sleep(4200);
    }
  })();
}

/* ---------- Bento: a live-looking incident log ---------- */
const LOG = [
  ['', 'HPA scaled booking from 3 to 6 replicas'],
  ['', 'argo cd synced routego-prod, healthy'],
  ['warn', 'trivy: 1 high CVE in base image, PR opened'],
  ['', 'terraform apply: 0 to add, 2 to change'],
  ['', 'canary payment-v7 at 25%, error rate 0.0%'],
  ['warn', 'alert: seat-inv queue lag above 2 s'],
  ['', 'rollback drill passed in 38 s'],
  ['', 'deploy v2.4.2 rolled out, 6/6 pods ready'],
];

function bentoLog() {
  const ul = document.querySelector('.mini-log');
  if (!ul) return;
  const gate = visibleGate(ul);
  let n = 0;
  let mins = 19 * 60 + 28;
  (async () => {
    await sleep(2500);
    for (;;) {
      await gate();
      const [lv, text] = LOG[n++ % LOG.length];
      mins = (mins + 4 + Math.floor(Math.random() * 7)) % (24 * 60);
      const li = document.createElement('li');
      li.className = 'is-new';
      li.innerHTML = `<span class="lv${lv ? ' lv--warn' : ''}"></span><time>${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}</time><span></span>`;
      li.lastElementChild.textContent = text;

      // FLIP: the remaining lines slide up by one row instead of jumping.
      const first = ul.firstElementChild;
      const shift = ul.children[1] ? ul.children[1].offsetTop - first.offsetTop : 0;
      first.remove();
      ul.append(li);
      [...ul.children].forEach((c) => { c.classList.remove('slide'); c.style.setProperty('--y', `${shift}px`); });
      void ul.offsetWidth;
      [...ul.children].forEach((c) => c.classList.add('slide'));
      await sleep(3200);
    }
  })();
}

/* ---------- Cursor spotlight on cards (fine pointers only) ---------- */
function spotlight() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  document.querySelectorAll('.bento .card, .hl').forEach((el) => {
    el.classList.add('spot');
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`);
      el.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  });
}

/* ---------- Curriculum: a rail that fills as you scroll through it ---------- */
function curriculumRail() {
  const list = document.getElementById('curriculum-list');
  if (!list || !list.children.length) return;
  const rail = document.createElement('div');
  rail.className = 'rail';
  rail.setAttribute('aria-hidden', 'true');
  rail.innerHTML = '<i></i>';
  list.append(rail);
  const fill = rail.firstElementChild;
  let queued = false;
  const update = () => {
    queued = false;
    const r = list.getBoundingClientRect();
    const mid = innerHeight * 0.6;
    const p = Math.max(0, Math.min(1, (mid - r.top) / Math.max(1, r.height)));
    fill.style.setProperty('--p', p.toFixed(3));
  };
  const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { addEventListener('scroll', onScroll, { passive: true }); update(); }
    else removeEventListener('scroll', onScroll);
  }).observe(list);
}

export function initMotion() {
  if (reduceMotion()) return;
  for (const f of [heroDash, bentoLog, spotlight, curriculumRail]) {
    try { f(); } catch (e) { console.warn('Motion init failed:', e); }
  }
}
