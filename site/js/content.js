import config from './config.js';

// Loads site content. With ?preview=1 and a signed-in admin session, reads the
// draft through the admin API; otherwise (or on any failure) the published file.
export async function loadContent() {
  const params = new URLSearchParams(location.search);
  if (params.get('preview') === '1') {
    // Set by /admin after sign-in. The admin opens the preview with window.open,
    // which copies sessionStorage into the new tab.
    const token = sessionStorage.getItem('ng_access_token');
    const fresh = Number(sessionStorage.getItem('ng_expires_at')) > Date.now();
    if (token && fresh && config.apiUrl) {
      try {
        const r = await fetch(`${config.apiUrl.replace(/\/$/, '')}/content`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (r.ok) return { data: await r.json(), preview: true };
      } catch { /* fall through to published content */ }
    }
  }
  const r = await fetch(config.contentUrl, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`content.json HTTP ${r.status}`);
  return { data: await r.json(), preview: false };
}
