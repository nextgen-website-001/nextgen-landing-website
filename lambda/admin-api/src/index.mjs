// Lambda entry point. Uses the AWS SDK v3 that ships with the Node.js 22.x
// runtime, so the function has no npm dependencies and no build step.
import { randomUUID } from 'node:crypto';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';
import { createApp } from './app.mjs';
import { presignPost } from './presign.mjs';

const { BUCKET, DISTRIBUTION_ID, AWS_REGION } = process.env;
const s3 = new S3Client({});
const cloudfront = new CloudFrontClient({});

// One JSON object per line: CloudWatch Logs Insights picks up every field.
const log = (entry) => process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), ...entry })}\n`);

const store = {
  async get(key, { ifMatch } = {}) {
    try {
      const res = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key, IfMatch: ifMatch }));
      return { body: await res.Body.transformToString('utf-8'), etag: res.ETag };
    } catch (e) {
      // Without s3:ListBucket (deliberately not granted) a missing key returns 403.
      if (e.name === 'NoSuchKey' || e.name === 'AccessDenied' || e.$metadata?.httpStatusCode === 404 || e.$metadata?.httpStatusCode === 403) return null;
      throw e;
    }
  },
  async put(key, body, { ifMatch, ifNoneMatch, cacheControl } = {}) {
    const res = await s3.send(new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: body,
      ContentType: 'application/json; charset=utf-8',
      CacheControl: cacheControl,
      IfMatch: ifMatch,
      IfNoneMatch: ifNoneMatch,
    }));
    return { etag: res.ETag, versionId: res.VersionId };
  },
  async invalidate(paths) {
    const res = await cloudfront.send(new CreateInvalidationCommand({
      DistributionId: DISTRIBUTION_ID,
      InvalidationBatch: { CallerReference: randomUUID(), Paths: { Quantity: paths.length, Items: paths } },
    }));
    return res.Invalidation?.Id ?? null;
  },
};

async function presign({ key, contentType, maxBytes }) {
  const credentials = await s3.config.credentials();
  return presignPost({
    bucket: BUCKET,
    region: AWS_REGION,
    key,
    contentType,
    maxBytes,
    cacheControl: 'public, max-age=31536000, immutable', // keys are random UUIDs, never reused
    credentials,
  });
}

export const handler = createApp({ store, presign, env: process.env, log, uuid: randomUUID });
