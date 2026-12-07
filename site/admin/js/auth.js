// Cognito managed login: Authorization Code flow with PKCE (S256).
// Tokens live in sessionStorage only (gone when the tab closes).
import config from '../../js/config.js';

const K = {
  access: 'ng_access_token', id: 'ng_id_token', refresh: 'ng_refresh_token', exp: 'ng_expires_at',
  verifier: 'ng_pkce_verifier', state: 'ng_pkce_state',
};
const ss = sessionStorage;
const domain = () => config.cognitoDomain.replace(/\/$/, '');
export const redirectUri = () => `${location.origin}/admin/`;
export const configured = () => Boolean(config.apiUrl && config.cognitoDomain && config.cognitoClientId && config.adminScope);

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function signIn() {
  const verifier = random(48);
  const state = random(16);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  ss.setItem(K.verifier, verifier);
  ss.setItem(K.state, state);
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: config.cognitoClientId,
    redirect_uri: redirectUri(),
    scope: `openid email ${config.adminScope}`,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  location.assign(`${domain()}/oauth2/authorize?${q}`);
}

async function tokenRequest(params) {
  const r = await fetch(`${domain()}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: config.cognitoClientId, ...params }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error_description || data.error || `Sign-in failed (HTTP ${r.status})`);
  ss.setItem(K.access, data.access_token);
  if (data.id_token) ss.setItem(K.id, data.id_token);
  if (data.refresh_token) ss.setItem(K.refresh, data.refresh_token);
  ss.setItem(K.exp, String(Date.now() + data.expires_in * 1000));
}

// Returns true if this page load was the redirect back from Cognito.
export async function handleRedirect() {
  const p = new URLSearchParams(location.search);
  if (!p.has('code') && !p.has('error')) return false;
  history.replaceState(null, '', redirectUri()); // drop ?code from the address bar
  if (p.has('error')) throw new Error(p.get('error_description') || p.get('error'));
  const verifier = ss.getItem(K.verifier);
  const expected = ss.getItem(K.state);
  ss.removeItem(K.verifier);
  ss.removeItem(K.state);
  if (!verifier || !expected || p.get('state') !== expected) throw new Error('Sign-in could not be verified. Please try again.');
  await tokenRequest({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: redirectUri(), code_verifier: verifier });
  return true;
}

export const hasSession = () => Boolean(ss.getItem(K.access) || ss.getItem(K.refresh));

// A valid access token (refreshed when it has under a minute left), or null.
let refreshing = null;
export async function getToken() {
  const token = ss.getItem(K.access);
  if (token && Date.now() < Number(ss.getItem(K.exp)) - 60_000) return token;
  const refresh = ss.getItem(K.refresh);
  if (!refresh) { clear(); return null; }
  refreshing ??= tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh })
    .then(() => true, () => false)
    .finally(() => { refreshing = null; });
  if (await refreshing) return ss.getItem(K.access);
  clear();
  return null;
}

function claims(jwt) {
  try {
    const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0))));
  } catch { return {}; }
}
export const userEmail = () => claims(ss.getItem(K.id) || '').email || '';

function clear() { [K.access, K.id, K.refresh, K.exp].forEach((k) => ss.removeItem(k)); }

export async function signOut() {
  const refresh = ss.getItem(K.refresh);
  clear();
  if (refresh) {
    await fetch(`${domain()}/oauth2/revoke`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: refresh, client_id: config.cognitoClientId }),
    }).catch(() => {});
  }
  const q = new URLSearchParams({ client_id: config.cognitoClientId, logout_uri: redirectUri() });
  location.assign(`${domain()}/logout?${q}`);
}
