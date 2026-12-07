import config from '../../js/config.js';
import { getToken } from './auth.js';

export class ApiError extends Error {
  constructor(status, body = {}) {
    super(body.error || `Request failed (HTTP ${status})`);
    this.status = status;
    this.details = body.details || [];
  }
}

export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const token = await getToken();
  if (!token) throw new ApiError(401, { error: 'Your session has expired. Please sign in again.' });
  let r;
  try {
    r = await fetch(`${config.apiUrl.replace(/\/$/, '')}${path}`, {
      method,
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: 'Could not reach the server. Check your connection and try again.' });
  }
  const text = await r.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
  if (!r.ok) throw new ApiError(r.status, data);
  return { data, headers: r.headers };
}
