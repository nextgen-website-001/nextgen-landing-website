// Resize in the browser (max 1600 px wide), convert to WebP, then upload
// straight to S3 with the presigned POST from the API.
import { api } from './api.js';

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_WIDTH = 1600;

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

export async function prepareImage(file, maxWidth = MAX_WIDTH) {
  if (!ACCEPTED.includes(file.type)) throw new Error('Please choose a JPEG, PNG or WebP image.');
  if (file.size > 25 * 1024 * 1024) throw new Error('That file is over 25 MB. Please choose a smaller image.');
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('This image could not be read.'); }
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  for (const q of [0.86, 0.78, 0.7, 0.6, 0.5]) {
    const blob = await toBlob(canvas, 'image/webp', q);
    // Browsers that cannot encode WebP silently return PNG: fall back to JPEG.
    const out = blob?.type === 'image/webp' ? blob : await toBlob(canvas, 'image/jpeg', q);
    if (out && out.size <= MAX_BYTES) return { blob: out, width: canvas.width, height: canvas.height };
  }
  throw new Error('This image is still over 2 MB after compression. Try a smaller image.');
}

// Returns the site path of the uploaded image, e.g. /media/<uuid>.webp
export async function uploadImage(file, onStatus = () => {}) {
  onStatus('Optimising…');
  const { blob } = await prepareImage(file);
  onStatus('Uploading…');
  const { data } = await api('/upload-url', { method: 'POST', body: { contentType: blob.type, size: blob.size } });
  const form = new FormData();
  Object.entries(data.fields).forEach(([k, v]) => form.append(k, v));
  form.append('file', blob); // must be the last field
  let r;
  try { r = await fetch(data.url, { method: 'POST', body: form }); } catch { throw new Error('Upload failed. Check your connection and try again.'); }
  if (!r.ok) throw new Error(`Upload was rejected by storage (HTTP ${r.status}).`);
  return data.path;
}
