// Small form engine: renders field definitions bound to the content object.
// Fields write straight into the object and call ctx.changed(); lists re-render
// themselves on add, delete and reorder.
import { icon, ICON_NAMES } from '../../js/icons.js';
import { uploadImage } from './image.js';

// ---------------------------------------------------------------- helpers
const A = {
  grip: '<circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
  'log-out': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
};
export const ic = (name) => (A[name]
  ? `<svg class="icon" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${A[name]}</svg>`
  : icon(name));

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

let seq = 0;
const nextId = () => `f${++seq}`;

export const getPath = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
export function setPath(o, path, v) {
  const keys = path.split('.');
  const last = keys.pop();
  let t = o;
  for (const k of keys) {
    if (t[k] === null || typeof t[k] !== 'object') t[k] = {};
    t = t[k];
  }
  t[last] = v;
}

// YouTube: accepts a bare ID or watch / youtu.be / shorts / embed / live URLs.
// Returns the 11-char ID, '' for empty input, or null if it is not a YouTube link.
export function parseYouTube(input) {
  const s = String(input || '').trim();
  if (!s) return '';
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else id = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/)?.[1];
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

export function parsePlaylist(input) {
  const s = String(input || '').trim();
  if (!s) return '';
  if (/^[A-Za-z0-9_-]{10,64}$/.test(s)) return s;
  try {
    const list = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).searchParams.get('list');
    return list && /^[A-Za-z0-9_-]{10,64}$/.test(list) ? list : null;
  } catch { return null; }
}

export const ytThumb = (id) => (/^[A-Za-z0-9_-]{11}$/.test(id || '') ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '');

// Stored as an ISO string in India time; edited as a local date-time.
const IST_MS = 330 * 60 * 1000;
function isoToIstInput(s) {
  const t = Date.parse(s || '');
  return Number.isNaN(t) ? '' : new Date(t + IST_MS).toISOString().slice(0, 16);
}

// ---------------------------------------------------------------- fields
function wrap(def, id, control, { inline = false } = {}) {
  const hintId = def.hint ? `${id}-hint` : null;
  const input = control.id === id ? control : control.querySelector(`#${id}`);
  input?.setAttribute('aria-describedby', [hintId, `${id}-err`].filter(Boolean).join(' '));
  const err = h('p', { class: 'field__err', id: `${id}-err`, hidden: true });
  const label = h('label', { for: id, class: 'field__label' }, def.label, def.required ? h('span', { class: 'req', 'aria-hidden': 'true', text: ' *' }) : null);
  return h('div', { class: `field field--${def.type}${def.wide ? ' field--wide' : ''}${inline ? ' field--inline' : ''}`, 'data-path': def.key },
    inline ? null : label,
    control,
    inline ? label : null,
    hintId ? h('p', { class: 'field__hint', id: hintId, text: def.hint }) : null,
    err);
}

function setError(fieldEl, message) {
  const err = fieldEl.querySelector('.field__err');
  err.textContent = message || '';
  err.hidden = !message;
  fieldEl.classList.toggle('has-error', Boolean(message));
}

const renderers = {
  text(def, t, ctx, id) {
    const input = h('input', { id, type: def.inputType || 'text', value: getPath(t, def.key) ?? '', maxlength: def.max, placeholder: def.placeholder, required: def.required, autocomplete: 'off', list: def.list,
      oninput: (e) => { setPath(t, def.key, e.target.value); ctx.changed(); } });
    return input;
  },
  url(def, t, ctx, id) {
    return renderers.text({ ...def, inputType: 'url', placeholder: def.placeholder || 'https://' }, t, ctx, id);
  },
  textarea(def, t, ctx, id) {
    return h('textarea', { id, rows: def.rows || 3, maxlength: def.max, placeholder: def.placeholder, required: def.required, value: getPath(t, def.key) ?? '',
      oninput: (e) => { setPath(t, def.key, e.target.value); ctx.changed(); } });
  },
  number(def, t, ctx, id) {
    const v = getPath(t, def.key);
    return h('input', { id, type: 'number', inputmode: 'numeric', step: 1, min: def.min, max: def.max, value: v ?? '',
      oninput: (e) => {
        const n = e.target.value === '' ? null : Number.parseInt(e.target.value, 10);
        setPath(t, def.key, Number.isNaN(n) ? null : n);
        ctx.changed();
      } });
  },
  lines(def, t, ctx, id) {
    const v = getPath(t, def.key) || [];
    return h('textarea', { id, rows: Math.min(14, Math.max(4, v.length + 1)), value: v.join('\n'),
      oninput: (e) => {
        setPath(t, def.key, e.target.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, def.max || 100));
        ctx.changed();
      } });
  },
  datetime(def, t, ctx, id) {
    return h('input', { id, type: 'datetime-local', value: isoToIstInput(getPath(t, def.key)),
      oninput: (e) => { setPath(t, def.key, e.target.value ? `${e.target.value.slice(0, 16)}:00+05:30` : ''); ctx.changed(); } });
  },
  switch(def, t, ctx, id) {
    return h('span', { class: 'switch' },
      h('input', { id, type: 'checkbox', role: 'switch', checked: def.defaultOn ? getPath(t, def.key) !== false : Boolean(getPath(t, def.key)),
        onchange: (e) => { setPath(t, def.key, e.target.checked); ctx.changed(); } }),
      h('span', { class: 'switch__track', 'aria-hidden': 'true' }));
  },
  icon(def, t, ctx, id) {
    const preview = h('span', { class: 'icon-preview', html: icon(getPath(t, def.key)) });
    const select = h('select', { id, onchange: (e) => { setPath(t, def.key, e.target.value); preview.innerHTML = icon(e.target.value); ctx.changed(); } },
      ICON_NAMES.map((n) => h('option', { value: n, text: n })));
    select.value = getPath(t, def.key) || ICON_NAMES[0];
    return h('div', { class: 'with-preview' }, preview, select);
  },
  youtube(def, t, ctx, id, fieldEl) {
    const current = getPath(t, def.key);
    const thumb = h('img', { class: 'yt-thumb', alt: '', width: 160, height: 90, hidden: !ytThumb(current), src: ytThumb(current) || null });
    const input = h('input', { id, type: 'text', inputmode: 'url', autocomplete: 'off', placeholder: 'Paste a YouTube link (watch, youtu.be or shorts)',
      value: current === 'REPLACE_ME' ? '' : (current || ''),
      oninput: (e) => {
        const vid = parseYouTube(e.target.value);
        if (vid === null) { setError(fieldEl(), 'That is not a YouTube video link.'); return; }
        setError(fieldEl(), '');
        if (vid && e.target.value.trim() !== vid) e.target.value = vid;
        setPath(t, def.key, vid);
        thumb.hidden = !vid;
        if (vid) thumb.src = ytThumb(vid);
        ctx.changed();
      } });
    return h('div', { class: 'with-thumb' }, input, thumb);
  },
  playlist(def, t, ctx, id, fieldEl) {
    return h('input', { id, type: 'text', autocomplete: 'off', placeholder: 'Playlist link or ID', value: getPath(t, def.key) || '',
      oninput: (e) => {
        const pid = parsePlaylist(e.target.value);
        if (pid === null) { setError(fieldEl(), 'That is not a YouTube playlist link.'); return; }
        setError(fieldEl(), '');
        if (pid && e.target.value.trim() !== pid) e.target.value = pid;
        setPath(t, def.key, pid);
        ctx.changed();
      } });
  },
  image(def, t, ctx, id, fieldEl) {
    const url = () => getPath(t, def.key) || '';
    const img = h('img', { class: 'img-field__preview', alt: '', hidden: !url(), src: url() || null });
    const empty = h('div', { class: 'img-field__empty', hidden: Boolean(url()), html: icon('image') });
    const status = h('span', { class: 'img-field__status', role: 'status' });
    const input = h('input', { id, type: 'text', class: 'img-field__url', value: url(), placeholder: '/media/… or https://…', autocomplete: 'off',
      oninput: (e) => { setPath(t, def.key, e.target.value.trim()); show(); ctx.changed(); } });
    const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true',
      onchange: async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setError(fieldEl(), '');
        uploadBtn.disabled = true;
        // Instant local preview while uploading.
        const local = URL.createObjectURL(f);
        img.src = local; img.hidden = false; empty.hidden = true;
        try {
          const path = await uploadImage(f, (s) => { status.textContent = s; });
          setPath(t, def.key, path);
          input.value = path;
          status.textContent = 'Uploaded';
          ctx.changed();
          ctx.toast('Image uploaded. Save the draft to keep it.');
        } catch (err) {
          status.textContent = '';
          setError(fieldEl(), err.message);
          show();
        } finally {
          URL.revokeObjectURL(local);
          uploadBtn.disabled = false;
          setTimeout(() => { if (status.textContent === 'Uploaded') status.textContent = ''; }, 2500);
        }
      } });
    const uploadBtn = h('button', { type: 'button', class: 'btn btn--sm', html: `${ic('upload')}<span>Upload image</span>`, onclick: () => file.click() });
    const removeBtn = h('button', { type: 'button', class: 'btn btn--sm btn--ghost', text: 'Remove',
      onclick: () => { setPath(t, def.key, ''); input.value = ''; show(); ctx.changed(); } });
    function show() {
      const u = url();
      img.hidden = !u; empty.hidden = Boolean(u); removeBtn.hidden = !u;
      if (u) img.src = u;
    }
    removeBtn.hidden = !url();
    img.addEventListener('error', () => { if (url()) status.textContent = 'Preview unavailable'; });
    img.addEventListener('load', () => { if (status.textContent === 'Preview unavailable') status.textContent = ''; });
    return h('div', { class: 'img-field' },
      h('div', { class: 'img-field__media' }, img, empty),
      h('div', { class: 'img-field__side' }, input, h('div', { class: 'img-field__actions' }, uploadBtn, removeBtn, status), file));
  },
};

export function field(def, target, ctx) {
  const id = nextId();
  let el;
  const control = renderers[def.type](def, target, ctx, id, () => el);
  el = wrap(def, id, control, { inline: def.type === 'switch' || def.type === 'check' });
  return el;
}
renderers.check = renderers.switch;

// ---------------------------------------------------------------- sortable lists
export function list(def, root, ctx) {
  const arr = () => {
    let a = getPath(root, def.key);
    if (!Array.isArray(a)) { a = []; setPath(root, def.key, a); }
    return a;
  };
  const ol = h('ol', { class: 'list', 'aria-label': def.title || def.noun });
  const count = h('span', { class: 'list__count' });
  const addBtn = h('button', { type: 'button', class: 'btn btn--sm btn--ghost list__add', html: `${ic('plus')}<span>Add ${def.noun}</span>`,
    onclick: () => {
      const items = arr();
      if (def.max && items.length >= def.max) return ctx.toast(`You can add up to ${def.max}.`, 'error');
      const item = { id: crypto.randomUUID(), visible: true, order: items.length + 1, ...def.create(items) };
      items.push(item);
      ctx.open.add(item.id);
      ctx.changed();
      render();
      ol.lastElementChild?.querySelector('input, textarea, select')?.focus();
    } });

  const renumber = () => arr().forEach((x, i) => { x.order = i + 1; });

  function moveBy(item, delta) {
    const items = arr();
    const i = items.indexOf(item);
    const j = i + delta;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    renumber();
    ctx.changed();
    render();
    ol.querySelector(`[data-id="${item.id}"] .item__handle`)?.focus();
    ctx.announce(`Moved to position ${j + 1} of ${items.length}`);
  }

  // Listeners go on the document: moving the row in the DOM would drop pointer
  // capture on the handle.
  function startDrag(e, li) {
    if (e.button !== 0) return;
    e.preventDefault();
    li.classList.add('is-dragging');
    ol.classList.add('is-sorting');
    const onMove = (ev) => {
      if (ev.clientY < 90) window.scrollBy(0, -14);
      else if (ev.clientY > window.innerHeight - 60) window.scrollBy(0, 14);
      const siblings = [...ol.children].filter((c) => c !== li);
      const before = siblings.find((c) => {
        const r = c.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
      });
      if (before) { if (li.nextElementSibling !== before) ol.insertBefore(li, before); } else if (ol.lastElementChild !== li) ol.append(li);
    };
    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      li.classList.remove('is-dragging');
      ol.classList.remove('is-sorting');
      const byId = new Map(arr().map((x) => [x.id, x]));
      const next = [...ol.children].map((c) => byId.get(c.dataset.id));
      const items = arr();
      if (next.some((x, i) => x !== items[i])) {
        items.splice(0, items.length, ...next);
        renumber();
        ctx.changed();
        ctx.announce(`Moved to position ${next.indexOf(byId.get(li.dataset.id)) + 1} of ${next.length}`);
      }
      li.querySelector('.item__handle')?.focus();
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  }

  function row(item) {
    const isOpen = ctx.open.has(item.id);
    const bodyId = `b-${item.id}`;
    const title = h('span', { class: 'item__title-text', text: def.summary(item) });
    const thumbUrl = def.thumb?.(item);
    const thumb = def.thumb ? h('span', { class: 'item__thumb' }, thumbUrl ? h('img', { src: thumbUrl, alt: '', loading: 'lazy' }) : null) : null;
    const body = h('div', { class: 'item__body', id: bodyId, hidden: !isOpen });
    const toggleBtn = h('button', { type: 'button', class: 'item__title', 'aria-expanded': String(isOpen), 'aria-controls': bodyId,
      onclick: () => {
        const open = body.hidden;
        body.hidden = !open;
        toggleBtn.setAttribute('aria-expanded', String(open));
        li.classList.toggle('is-open', open);
        if (open) { ctx.open.add(item.id); if (!body.firstChild) fill(); } else ctx.open.delete(item.id);
      } },
    thumb, title, h('span', { class: 'item__chev', html: icon('chevron-down') }));
    const vis = h('label', { class: 'switch switch--sm', title: 'Show on the site' },
      h('input', { type: 'checkbox', role: 'switch', checked: item.visible !== false, 'aria-label': `Show "${def.summary(item)}" on the site`,
        onchange: (e) => { item.visible = e.target.checked; li.classList.toggle('is-hidden', !e.target.checked); ctx.changed(); } }),
      h('span', { class: 'switch__track', 'aria-hidden': 'true' }));
    const handle = h('button', { type: 'button', class: 'item__handle', html: ic('grip'), 'aria-label': `Reorder "${def.summary(item)}". Use the up and down arrow keys.`,
      onpointerdown: (e) => startDrag(e, li),
      onkeydown: (e) => {
        if (e.key === 'ArrowUp') { e.preventDefault(); moveBy(item, -1); }
        if (e.key === 'ArrowDown') { e.preventDefault(); moveBy(item, 1); }
      } });
    const del = h('button', { type: 'button', class: 'icon-btn icon-btn--danger', html: ic('trash'), 'aria-label': `Delete "${def.summary(item)}"`,
      onclick: async () => {
        const ok = await ctx.confirm({ title: `Delete this ${def.noun}?`, message: `"${def.summary(item)}" will be removed from the draft. You can undo by not saving, or by restoring an older version.`, ok: 'Delete', danger: true });
        if (!ok) return;
        const items = arr();
        items.splice(items.indexOf(item), 1);
        renumber();
        ctx.changed();
        render();
        ctx.toast(`${def.noun[0].toUpperCase()}${def.noun.slice(1)} deleted`);
      } });

    const fill = () => {
      body.append(h('div', { class: 'grid' }, def.fields.map((f) => field(f, item, {
        ...ctx,
        changed: () => {
          const s = def.summary(item);
          title.textContent = s;
          if (def.thumb) {
            const u = def.thumb(item);
            thumb.replaceChildren(...(u ? [h('img', { src: u, alt: '' })] : []));
          }
          ctx.changed();
        },
      }))));
    };
    if (isOpen) fill();
    const li = h('li', { class: `item${isOpen ? ' is-open' : ''}${item.visible === false ? ' is-hidden' : ''}`, 'data-id': item.id },
      h('div', { class: 'item__bar' }, handle, toggleBtn, vis, del), body);
    return li;
  }

  function render() {
    const items = arr();
    ol.replaceChildren(...items.map(row));
    count.textContent = `${items.length}${def.max ? ` / ${def.max}` : ''}`;
    addBtn.disabled = Boolean(def.max && items.length >= def.max);
    ol.hidden = items.length === 0;
    empty.hidden = items.length > 0;
  }
  const empty = h('p', { class: 'list__empty', text: `No ${def.noun}s yet.` });
  const wrapEl = h('div', { class: 'list-wrap', 'data-path': def.key }, ol, empty, h('div', { class: 'list__foot' }, addBtn, count));
  render();
  return wrapEl;
}
