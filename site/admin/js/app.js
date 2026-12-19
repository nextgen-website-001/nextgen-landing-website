import { starterFor } from './starter.js';
import config from '../../js/config.js';
import { configured, handleRedirect, hasSession, signIn, signOut, userEmail, getToken } from './auth.js';
import { api, ApiError } from './api.js';
import { h, ic, field, list } from './forms.js';
import { SECTIONS, sectionForPath } from './sections.js';

const $ = (id) => document.getElementById(id);
const STASH = 'ng_admin_stash'; // unsaved edits kept across a re-login

const state = {
  content: null,
  etag: null,          // ETag of content/draft.json, or null when no draft exists yet
  saved: '',           // JSON of the last saved draft
  published: '',       // JSON of the live content.json (without updatedAt)
  publishedAt: '',
  busy: false,
  section: 'site',
  open: new Set(),     // expanded list items
};

const strip = (c) => { const { updatedAt, ...rest } = c || {}; return JSON.stringify(rest); };
const dirty = () => state.content && JSON.stringify(state.content) !== state.saved;
const unpublished = () => state.content && strip(state.content) !== state.published;

// ---------------------------------------------------------------- screens
function show(screen) {
  for (const id of ['screen-loading', 'screen-login', 'shell']) $(id).hidden = id !== screen;
}

function loginScreen(message = '', isError = false) {
  const msg = $('login-msg');
  msg.textContent = message;
  msg.hidden = !message;
  msg.classList.toggle('is-error', isError);
  $('btn-switch').hidden = !hasSession();
  show('screen-login');
}

// ---------------------------------------------------------------- feedback
function toast(message, type = 'ok') {
  const t = h('div', { class: `toast toast--${type}`, role: type === 'error' ? 'alert' : 'status', text: message });
  $('toasts').append(t);
  setTimeout(() => t.classList.add('is-leaving'), type === 'error' ? 6000 : 3200);
  setTimeout(() => t.remove(), type === 'error' ? 6400 : 3600);
}
const announce = (m) => { $('sr-live').textContent = ''; setTimeout(() => { $('sr-live').textContent = m; }, 30); };

function confirmDialog({ title, message, ok = 'OK', cancel = 'Cancel', danger = false }) {
  const d = $('dialog');
  $('dialog-title').textContent = title;
  $('dialog-msg').textContent = message;
  const okBtn = $('dialog-ok');
  okBtn.textContent = ok;
  okBtn.className = `btn ${danger ? 'btn--danger' : 'btn--primary'}`;
  $('dialog-cancel').textContent = cancel;
  $('dialog-cancel').hidden = !cancel;
  d.returnValue = '';
  d.showModal();
  okBtn.focus();
  return new Promise((resolve) => d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true }));
}

function updateStatus() {
  const s = $('status');
  let text, kind;
  if (state.busy) { text = state.busy; kind = 'busy'; }
  else if (dirty()) { text = 'Unsaved changes'; kind = 'dirty'; }
  else if (unpublished()) { text = 'Draft saved, not published'; kind = 'draft'; }
  else { text = 'Published'; kind = 'live'; }
  s.dataset.kind = kind;
  $('status-text').textContent = text;
  $('btn-save').disabled = Boolean(state.busy) || !dirty();
  $('btn-publish').disabled = Boolean(state.busy) || (!dirty() && !unpublished());
  $('btn-preview').disabled = Boolean(state.busy);
  $('published-at').textContent = state.publishedAt
    ? `Live version from ${new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(state.publishedAt))} IST`
    : '';
}

// ---------------------------------------------------------------- errors
function showErrors(details = []) {
  const box = $('errors');
  if (!details.length) { box.hidden = true; box.replaceChildren(); return; }
  box.replaceChildren(
    h('h2', { text: `Fix ${details.length === 1 ? 'this problem' : `these ${details.length} problems`} before saving` }),
    h('ul', {}, details.map((d) => h('li', {},
      h('button', { type: 'button', class: 'link', text: `${d.path}`, onclick: () => { go(sectionForPath(d.path)); } }),
      ` ${d.message}`))),
  );
  box.hidden = false;
  box.focus();
}

async function handleError(e, action) {
  if (e instanceof ApiError && e.status === 401) {
    sessionStorage.setItem(STASH, JSON.stringify({ content: state.content, etag: state.etag, saved: state.saved }));
    const again = await confirmDialog({ title: 'Session expired', message: 'Please sign in again. Your unsaved changes are kept and will be restored.', ok: 'Sign in', cancel: '' });
    if (again) signIn();
    return;
  }
  if (e instanceof ApiError && e.status === 412) {
    const reload = await confirmDialog({
      title: 'The draft changed somewhere else',
      message: 'Someone (or another tab) saved the draft after you opened it. Load the latest draft? Your unsaved changes here will be lost.',
      ok: 'Load latest', cancel: 'Keep editing',
    });
    if (reload) await load();
    return;
  }
  if (e instanceof ApiError && e.status === 422) { showErrors(e.details); toast(e.message, 'error'); return; }
  toast(`${action} failed: ${e.message}`, 'error');
}

// ---------------------------------------------------------------- data
function normalise(c) {
  c.site ??= {}; c.site.social ??= {};
  c.announcement ??= { enabled: false, text: '' };
  c.comparison ??= { problems: [], solutions: [] };
  c.project ??= {}; c.project.highlights ??= []; c.project.screenshots ??= [];
  c.batch ??= {}; c.batch.includes ??= [];
  for (const k of ['durationWeeks', 'seatsTotal']) if (c.batch[k] === '' || c.batch[k] === undefined) c.batch[k] = null;
  c.trainer ??= {}; c.trainer.certifications ??= [];
  c.playlistId ??= '';
  return c;
}

async function loadPublished() {
  try {
    const r = await fetch(`${config.contentUrl}?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const live = await r.json();
    state.published = strip(normalise(live));
    state.publishedAt = live.updatedAt || '';
  } catch { /* status just shows "not published" */ }
}

async function load() {
  show('screen-loading');
  const [{ data, headers }] = await Promise.all([api('/content'), loadPublished()]);
  state.content = normalise(data);
  state.etag = headers.get('etag');
  state.saved = JSON.stringify(state.content);
  // Sections added after launch arrive pre-filled as unsaved changes to review.
  const added = ['audience', 'career', 'week'].filter((k) => !state.content[k]);
  for (const k of added) state.content[k] = starterFor(k);
  if (added.length) setTimeout(() => toast('New sections were filled in with suggested text: Audience and career, and A week in the course (under Batch). Review them, then save and publish.'), 0);

  const stash = sessionStorage.getItem(STASH);
  if (stash) {
    sessionStorage.removeItem(STASH);
    try {
      const s = JSON.parse(stash);
      if (s.content && s.etag === state.etag) {
        state.content = normalise(s.content);
        toast('Your unsaved changes were restored.');
      } else if (s.content) {
        toast('The draft changed while you were signed out, so your unsaved changes could not be restored.', 'error');
      }
    } catch { /* ignore */ }
  }
  show('shell');
  render();
}

async function save({ quiet = false } = {}) {
  if (!dirty()) return true;
  state.busy = 'Saving…'; updateStatus();
  try {
    const headers = state.etag ? { 'if-match': state.etag } : { 'if-none-match': '*' };
    const { data } = await api('/content', { method: 'PUT', body: state.content, headers });
    state.etag = data.etag;
    state.saved = JSON.stringify(state.content);
    showErrors([]);
    if (!quiet) toast('Draft saved');
    return true;
  } catch (e) {
    await handleError(e, 'Save');
    return false;
  } finally {
    state.busy = false; updateStatus();
  }
}

async function publish() {
  const ok = await confirmDialog({
    title: 'Publish to the live site?',
    message: 'Visitors will see these changes within a minute. The previous version stays in S3 version history if you need to roll back.',
    ok: 'Publish',
  });
  if (!ok || !(await save({ quiet: true }))) return;
  state.busy = 'Publishing…'; updateStatus();
  try {
    const { data } = await api('/publish', { method: 'POST', headers: state.etag ? { 'if-match': state.etag } : {} });
    state.etag = data.etag;
    state.content.updatedAt = data.updatedAt;
    state.saved = JSON.stringify(state.content);
    state.published = strip(state.content);
    state.publishedAt = data.updatedAt;
    toast('Published. The live site updates within a minute.');
  } catch (e) {
    await handleError(e, 'Publish');
  } finally {
    state.busy = false; updateStatus();
  }
}

async function preview() {
  if (!(await save({ quiet: true }))) return;
  if (!(await getToken())) return handleError(new ApiError(401), 'Preview');
  // window.open (with an opener) copies sessionStorage, so the preview tab can
  // read the draft with this session's token.
  const w = window.open('/?preview=1', 'ng-preview');
  if (!w) toast('Your browser blocked the preview window. Allow pop-ups for this site.', 'error');
}

// ---------------------------------------------------------------- render
function go(id) {
  if (!SECTIONS.some((s) => s.id === id)) id = 'site';
  if (location.hash !== `#${id}`) history.replaceState(null, '', `#${id}`);
  state.section = id;
  render();
  $('main').focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
}

function renderNav() {
  $('nav').replaceChildren(...SECTIONS.map((s) => h('li', {},
    h('a', { href: `#${s.id}`, class: 'nav__link', 'aria-current': s.id === state.section ? 'page' : false, html: `${ic(s.icon)}<span>${s.title}</span>`,
      onclick: (e) => { e.preventDefault(); go(s.id); } }))));
}

function renderCategories() {
  const cats = [...new Set(['Kubernetes', 'Terraform', 'AWS', 'CI/CD', 'Student Stories', ...(state.content.videos || []).map((v) => v.category).filter(Boolean)])];
  $('dl-categories').replaceChildren(...cats.map((c) => h('option', { value: c })));
}

function render() {
  renderNav();
  renderCategories();
  const sec = SECTIONS.find((s) => s.id === state.section);
  const ctx = { changed: updateStatus, toast, confirm: confirmDialog, announce, open: state.open };
  $('section-title').textContent = sec.title;
  $('section-body').replaceChildren(...sec.groups.map((g) => h('section', { class: 'card' },
    h('header', { class: 'card__head' }, h('h2', { text: g.title }), g.desc ? h('p', { text: g.desc }) : null),
    g.list ? list({ ...g.list, title: g.title }, state.content, ctx) : h('div', { class: 'grid' }, g.fields.map((f) => field(f, state.content, ctx))))));
  $('user-email').textContent = userEmail();
  updateStatus();
}

// ---------------------------------------------------------------- boot
async function boot() {
  $('btn-signin').addEventListener('click', () => signIn());
  $('btn-switch').addEventListener('click', () => signOut());
  const onSignOut = async () => {
    if (dirty() && !(await confirmDialog({ title: 'Sign out?', message: 'You have unsaved changes. They will be lost.', ok: 'Sign out', danger: true }))) return;
    state.content = null;
    signOut();
  };
  $('btn-signout').addEventListener('click', onSignOut);
  $('btn-signout-top').addEventListener('click', onSignOut);
  $('btn-save').addEventListener('click', () => save());
  $('btn-publish').addEventListener('click', publish);
  $('btn-preview').addEventListener('click', preview);
  $('dialog').addEventListener('click', (e) => { if (e.target === $('dialog')) $('dialog').close(); });
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && state.content) { e.preventDefault(); save(); }
  });
  window.addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('hashchange', () => { if (state.content) go(location.hash.slice(1)); });
  state.section = location.hash.slice(1) || 'site';

  if (!configured()) {
    return loginScreen('The admin panel is not configured yet: js/config.js has no API or Cognito settings. Deploy with scripts/build-site.sh (see README).', true);
  }
  try {
    await handleRedirect();
  } catch (e) {
    return loginScreen(e.message, true);
  }
  if (!hasSession()) return loginScreen();
  try {
    await load();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return loginScreen('Your session has expired. Please sign in again.');
    if (e instanceof ApiError && e.status === 403) return loginScreen('This account is not an admin. Ask the site owner to add you to the admins group.', true);
    loginScreen(`Could not load content: ${e.message}`, true);
  }
}

boot();
