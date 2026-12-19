import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateContent, validateUpload } from '../src/schema.mjs';

const seed = () => {
  const c = JSON.parse(readFileSync(new URL('../../../seed/content.json', import.meta.url), 'utf8'));
  delete c._demo; // the seed script strips this marker before upload
  return c;
};
const paths = (errs) => errs.map((e) => `${e.path}: ${e.message}`);

test('seed content is valid', () => {
  assert.deepEqual(paths(validateContent(seed())), []);
});

test('the _demo marker is an unknown field', () => {
  const c = seed(); c._demo = 'x';
  assert.deepEqual(paths(validateContent(c)), ['_demo: is not an allowed field']);
});

test('unknown nested fields are rejected', () => {
  const c = seed(); c.faq[0].extra = 1; c.site.social.tiktok = 'https://x.y';
  const p = paths(validateContent(c));
  assert.ok(p.includes('site.social.tiktok: is not an allowed field'));
  assert.ok(p.includes('faq[0].extra: is not an allowed field'));
});

test('missing required sections are reported', () => {
  const c = seed(); delete c.batch;
  assert.deepEqual(paths(validateContent(c)), ['batch: is required']);
});

test('URLs: https and same-site paths only', () => {
  for (const bad of ['javascript:alert(1)', 'http://example.com', '//evil.com/x', 'data:text/html,hi', 'not a url']) {
    const c = seed(); c.trainer.photo = bad;
    assert.equal(validateContent(c).length, 1, bad);
  }
  for (const ok of ['', '/media/a.webp', 'https://placehold.co/1x1', '#batch']) {
    const c = seed(); c.trainer.photo = ok;
    assert.deepEqual(validateContent(c), [], ok);
  }
});

test('YouTube IDs', () => {
  const c = seed();
  c.project.demoVideoId = 'dQw4w9WgXcQ'; assert.deepEqual(validateContent(c), []);
  c.project.demoVideoId = 'https://youtu.be/dQw4w9WgXcQ'; assert.equal(validateContent(c).length, 1);
});

test('types, limits and duplicate ids', () => {
  const c = seed();
  c.batch.seatsTotal = '30';
  c.batch.durationWeeks = null;
  c.stats[0].visible = 'yes';
  c.faq[1].id = c.faq[0].id;
  c.hero.headline = 'x'.repeat(141);
  c.batch.startDate = '11/01/2027';
  const p = paths(validateContent(c));
  assert.deepEqual(p.sort(), [
    'batch.seatsTotal: must be a whole number or empty',
    'batch.startDate: must be an ISO date, e.g. 2027-01-11T19:00:00+05:30',
    'faq[1].id: is duplicated',
    'hero.headline: must be at most 140 characters',
    'stats[0].visible: must be true or false',
  ]);
});

test('list size limits', () => {
  const c = seed();
  c.stats = Array.from({ length: 9 }, (_, i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, label: 'a', value: '1' }));
  assert.deepEqual(paths(validateContent(c)), ['stats: can have at most 8 items']);
});

test('non-objects are rejected', () => {
  assert.deepEqual(paths(validateContent(null)), [': must be an object']);
  assert.deepEqual(paths(validateContent([])), [': must be an object']);
});

test('upload requests', () => {
  assert.deepEqual(validateUpload({ contentType: 'image/webp', size: 1000 }), []);
  assert.equal(validateUpload({ contentType: 'image/svg+xml', size: 10 }).length, 1);
  assert.equal(validateUpload({ contentType: 'toString', size: 10 }).length, 1);
  assert.equal(validateUpload({ contentType: 'image/png', size: 2 * 1024 * 1024 + 1 }).length, 1);
  assert.equal(validateUpload({ contentType: 'image/png', size: 10, key: 'x' }).length, 1);
});

test('site.showPopups is optional and must be a boolean', () => {
  const c = seed(); delete c.site.showPopups;
  assert.deepEqual(paths(validateContent(c)), []);
  c.site.showPopups = 'yes';
  assert.deepEqual(paths(validateContent(c)), ['site.showPopups: must be true or false']);
});

test('audience, career, week and batch emi/refund are optional', () => {
  const c = seed();
  for (const k of ['audience', 'career', 'week']) delete c[k];
  delete c.batch.emi; delete c.batch.refundPolicy;
  assert.deepEqual(paths(validateContent(c)), []);
});

test('new sections are validated strictly', () => {
  const c = seed();
  c.career.items[0].icon = 'Bad Icon!';
  c.week.items[0].extra = 1;
  c.audience.forYou[0].text = 'x'.repeat(301);
  const p = paths(validateContent(c));
  assert.ok(p.some((x) => x.startsWith('career.items[0].icon')));
  assert.ok(p.includes('week.items[0].extra: is not an allowed field'));
  assert.ok(p.some((x) => x.startsWith('audience.forYou[0].text')));
});
