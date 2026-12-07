// S3 presigned POST (SigV4), dependency-free. Unlike a presigned PUT, the
// signed policy lets S3 itself enforce the exact key, content type and size.
import { createHmac } from 'node:crypto';

const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

export function presignPost({
  bucket, region, key, contentType, maxBytes, cacheControl, credentials, expiresInSec = 300, now = new Date(),
}) {
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); // 20270111T133000Z
  const day = amzDate.slice(0, 8);
  const credential = `${credentials.accessKeyId}/${day}/${region}/s3/aws4_request`;

  const fields = {
    key,
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    'x-amz-algorithm': 'AWS4-HMAC-SHA256',
    'x-amz-credential': credential,
    'x-amz-date': amzDate,
  };
  if (credentials.sessionToken) fields['x-amz-security-token'] = credentials.sessionToken;

  const policy = {
    expiration: new Date(now.getTime() + expiresInSec * 1000).toISOString(),
    conditions: [
      { bucket },
      ['content-length-range', 1, maxBytes],
      ...Object.entries(fields).map(([k, v]) => ({ [k]: v })),
    ],
  };
  const policyB64 = Buffer.from(JSON.stringify(policy)).toString('base64');

  const signingKey = hmac(hmac(hmac(hmac(`AWS4${credentials.secretAccessKey}`, day), region), 's3'), 'aws4_request');
  fields.Policy = policyB64;
  fields['X-Amz-Signature'] = createHmac('sha256', signingKey).update(policyB64).digest('hex');

  return { url: `https://${bucket}.s3.${region}.amazonaws.com/`, fields };
}
