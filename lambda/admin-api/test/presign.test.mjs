import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { presignPost } from '../src/presign.mjs';

const creds = { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', sessionToken: 'TOKEN' };
const now = new Date('2027-01-11T13:30:00.000Z');
const post = () => presignPost({
  bucket: 'b', region: 'ap-south-1', key: 'media/x.webp', contentType: 'image/webp',
  maxBytes: 2097152, cacheControl: 'public, max-age=31536000, immutable', credentials: creds, now,
});

test('fields and URL', () => {
  const { url, fields } = post();
  assert.equal(url, 'https://b.s3.ap-south-1.amazonaws.com/');
  assert.equal(fields['x-amz-credential'], 'AKIDEXAMPLE/20270111/ap-south-1/s3/aws4_request');
  assert.equal(fields['x-amz-date'], '20270111T133000Z');
  assert.equal(fields['x-amz-security-token'], 'TOKEN');
  assert.equal(fields['Content-Type'], 'image/webp');
});

test('policy pins bucket, key, type and size, expires in 5 minutes', () => {
  const policy = JSON.parse(Buffer.from(post().fields.Policy, 'base64').toString());
  assert.equal(policy.expiration, '2027-01-11T13:35:00.000Z');
  assert.deepEqual(policy.conditions.slice(0, 4), [
    { bucket: 'b' }, ['content-length-range', 1, 2097152], { key: 'media/x.webp' }, { 'Content-Type': 'image/webp' },
  ]);
});

test('signature is SigV4 HMAC of the policy', () => {
  const { fields } = post();
  const h = (k, d) => createHmac('sha256', k).update(d).digest();
  const key = h(h(h(h(`AWS4${creds.secretAccessKey}`, '20270111'), 'ap-south-1'), 's3'), 'aws4_request');
  assert.equal(fields['X-Amz-Signature'], createHmac('sha256', key).update(fields.Policy).digest('hex'));
  assert.match(fields['X-Amz-Signature'], /^[0-9a-f]{64}$/);
});
