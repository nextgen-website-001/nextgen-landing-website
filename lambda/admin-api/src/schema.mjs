// Strict validator for content.json. No dependencies.
// Every object rejects unknown fields; every string and list has a size limit.
// validateContent(x) returns a list of { path, message } (empty = valid).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/;
const ICON = /^[a-z0-9-]{1,40}$/;

// ---------------------------------------------------------------- primitives
const str = (max, { min = 0, pattern, label } = {}) => (v, path, err) => {
  if (typeof v !== 'string') return err(path, 'must be a string');
  if (v.length < min) return err(path, min === 1 ? 'is required' : `must be at least ${min} characters`);
  if (v.length > max) return err(path, `must be at most ${max} characters`);
  if (pattern && v !== '' && !pattern.test(v)) err(path, `is not a valid ${label || 'value'}`);
};

// Same-site path ("/img/x.webp", "/media/x.webp", "#batch") or an https URL.
const url = (max = 500) => (v, path, err) => {
  if (typeof v !== 'string') return err(path, 'must be a string');
  if (v.length > max) return err(path, `must be at most ${max} characters`);
  if (v === '' || v.startsWith('#')) return;
  if (v.startsWith('/') && !v.startsWith('//') && !/[\s\\]/.test(v)) return;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:') err(path, 'must start with https://');
  } catch { err(path, 'is not a valid URL'); }
};

const videoId = (v, path, err) => {
  if (typeof v !== 'string') return err(path, 'must be a string');
  if (v !== '' && v !== 'REPLACE_ME' && !VIDEO_ID.test(v)) err(path, 'is not a valid YouTube video ID');
};

const bool = (v, path, err) => { if (typeof v !== 'boolean') err(path, 'must be true or false'); };

const int = (min, max, { nullable = false } = {}) => (v, path, err) => {
  if (v === null && nullable) return;
  if (!Number.isInteger(v)) return err(path, nullable ? 'must be a whole number or empty' : 'must be a whole number');
  if (v < min || v > max) err(path, `must be between ${min} and ${max}`);
};

const date = (v, path, err) => {
  if (typeof v !== 'string') return err(path, 'must be a string');
  if (v === '') return;
  if (!ISO_DATE.test(v) || Number.isNaN(Date.parse(v))) err(path, 'must be an ISO date, e.g. 2027-01-11T19:00:00+05:30');
};

// ---------------------------------------------------------------- combinators
// shape: { key: validator }. Keys ending in "?" are optional.
const obj = (shape) => {
  const fields = Object.entries(shape).map(([k, fn]) => ({ key: k.replace(/\?$/, ''), optional: k.endsWith('?'), fn }));
  const known = new Set(fields.map((f) => f.key));
  return (v, path, err) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return err(path, 'must be an object');
    for (const k of Object.keys(v)) if (!known.has(k)) err(join(path, k), 'is not an allowed field');
    for (const f of fields) {
      if (!(f.key in v)) { if (!f.optional) err(join(path, f.key), 'is required'); continue; }
      f.fn(v[f.key], join(path, f.key), err);
    }
  };
};

const arr = (item, max) => (v, path, err) => {
  if (!Array.isArray(v)) return err(path, 'must be a list');
  if (v.length > max) return err(path, `can have at most ${max} items`);
  const seen = new Set();
  v.forEach((x, i) => {
    item(x, `${path}[${i}]`, err);
    if (x && typeof x === 'object' && typeof x.id === 'string') {
      if (seen.has(x.id)) err(`${path}[${i}].id`, 'is duplicated');
      seen.add(x.id);
    }
  });
};

// List items carry a stable id plus optional visibility and order.
const item = (shape) => obj({
  id: str(36, { min: 1, pattern: UUID, label: 'UUID' }),
  'visible?': bool,
  'order?': int(0, 100000),
  ...shape,
});

const join = (path, key) => (path ? `${path}.${key}` : key);

// ---------------------------------------------------------------- content.json
const SHORT = 120;
const MEDIUM = 300;
const LONG = 4000;

export const contentSchema = obj({
  site: obj({
    brandName: str(60, { min: 1 }),
    tagline: str(MEDIUM),
    whatsappCommunityUrl: url(),
    whatsappChatUrl: url(),
    social: obj({ 'youtube?': url(), 'linkedin?': url(), 'instagram?': url() }),
    'showPopups?': bool,
  }),
  announcement: obj({ enabled: bool, text: str(160) }),
  hero: obj({ headline: str(140, { min: 1 }), subheadline: str(400), trainerImage: url() }),
  stats: arr(item({ label: str(60), value: str(20) }), 8),
  'comparison?': obj({
    problems: arr(item({ text: str(MEDIUM) }), 12),
    solutions: arr(item({ text: str(MEDIUM) }), 12),
  }),
  features: arr(item({ icon: str(40, { pattern: ICON, label: 'icon name' }), title: str(SHORT), text: str(MEDIUM) }), 12),
  'audience?': obj({
    forYou: arr(item({ text: str(MEDIUM) }), 10),
    notForYou: arr(item({ text: str(MEDIUM) }), 10),
  }),
  'career?': obj({
    intro: str(MEDIUM),
    note: str(MEDIUM),
    items: arr(item({ icon: str(40, { pattern: ICON, label: 'icon name' }), title: str(SHORT), text: str(MEDIUM) }), 12),
  }),
  'week?': obj({ items: arr(item({ day: str(40), title: str(SHORT), text: str(MEDIUM) }), 10) }),
  project: obj({
    title: str(SHORT),
    description: str(LONG),
    architectureImage: url(),
    demoVideoId: videoId,
    'highlights?': arr(item({ title: str(SHORT), text: str(MEDIUM) }), 12),
    screenshots: arr(item({ url: url(), caption: str(160) }), 24),
  }),
  batch: obj({
    name: str(SHORT),
    startDate: date,
    days: str(SHORT),
    timing: str(SHORT),
    durationWeeks: int(1, 520, { nullable: true }),
    mode: str(SHORT),
    seatsTotal: int(1, 10000, { nullable: true }),
    fee: str(60),
    'emi?': str(SHORT),
    'refundPolicy?': str(MEDIUM),
    includes: arr(str(MEDIUM), 20),
  }),
  curriculum: arr(item({
    module: str(10),
    title: str(SHORT, { min: 1 }),
    'outcome?': str(MEDIUM * 2),
    'milestone?': str(MEDIUM * 2),
    topics: arr(str(MEDIUM), 40),
  }), 40),
  sampleClass: obj({ title: str(SHORT), description: str(1000), videoId }),
  trainer: obj({
    name: str(80),
    role: str(SHORT),
    bio: str(LONG),
    photo: url(),
    certifications: arr(item({ name: str(SHORT), url: url() }), 12),
  }),
  videos: arr(item({
    videoId,
    title: str(SHORT),
    category: str(40),
    featured: bool,
  }), 100),
  playlistId: str(64, { pattern: PLAYLIST_ID, label: 'playlist ID' }),
  testimonials: arr(item({
    name: str(80, { min: 1 }),
    role: str(80),
    company: str(80),
    photo: url(),
    text: str(1200),
    linkedinUrl: url(),
    videoId,
  }), 60),
  faq: arr(item({ q: str(200, { min: 1 }), a: str(2000, { min: 1 }) }), 40),
  updatedAt: str(40),
});

export function validateContent(value, max = 50) {
  const errors = [];
  const err = (path, message) => { if (errors.length < max) errors.push({ path, message }); };
  contentSchema(value, '', err);
  return errors;
}

// Upload requests: { contentType, size }
export const UPLOAD_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export function validateUpload(body) {
  const errors = [];
  const err = (path, message) => errors.push({ path, message });
  obj({
    contentType: (v, p, e) => { if (typeof v !== 'string' || !Object.hasOwn(UPLOAD_TYPES, v)) e(p, 'must be image/jpeg, image/png or image/webp'); },
    size: int(1, MAX_UPLOAD_BYTES),
  })(body, '', err);
  return errors;
}
