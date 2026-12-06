import { initPage } from './page.js';
import { esc, visibleSorted, ytFacade, initYouTube, reveal, stagger } from './ui.js';

const grid = document.getElementById('vgrid');
const tabs = document.getElementById('tabs');
const empty = document.getElementById('vempty');

function render(videos, cat) {
  const list = cat === 'All' ? videos : videos.filter((v) => v.category === cat);
  grid.innerHTML = list.map((v) => `<article class="card vcard">${ytFacade(v.videoId, v.title)}
    <div class="vcard__body"><p class="vcard__cat">${esc(v.category || 'Video')}</p><h2>${esc(v.title)}</h2></div></article>`).join('');
  empty.hidden = list.length > 0;
  stagger(grid, 50);
  reveal(grid);
}

(async () => {
  initYouTube();
  const data = await initPage();
  if (!data) { empty.textContent = 'Videos could not be loaded right now. Please refresh in a moment.'; empty.hidden = false; document.body.classList.add('ready'); return; }
  // Featured first, then by order
  const videos = visibleSorted(data.videos).sort((a, b) => (b.featured === true) - (a.featured === true) || (a.order ?? 0) - (b.order ?? 0));
  const cats = ['All', ...new Set(videos.map((v) => v.category).filter(Boolean))];
  const initial = new URLSearchParams(location.search).get('category');
  let current = cats.includes(initial) ? initial : 'All';
  tabs.innerHTML = cats.map((c) => `<button class="tab" type="button" aria-pressed="${c === current}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    current = b.dataset.cat;
    tabs.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-pressed', String(t === b)));
    const u = new URL(location.href);
    if (current === 'All') u.searchParams.delete('category'); else u.searchParams.set('category', current);
    history.replaceState(null, '', u);
    render(videos, current);
  });
  render(videos, current);
  document.body.classList.add('ready');

  const pid = data.playlistId;
  if (typeof pid === 'string' && /^[A-Za-z0-9_-]{10,64}$/.test(pid)) {
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/videoseries?list=${pid}&rel=0`;
    f.title = 'YouTube playlist'; f.loading = 'lazy'; f.allowFullscreen = true;
    f.allow = 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    document.getElementById('playlist-embed').append(f);
    document.getElementById('playlist').hidden = false;
  }
})();
