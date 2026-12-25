import fs from 'node:fs';
import crypto from 'node:crypto';

const privateKey = process.env.VAPID_PRIVATE_KEY;
const publicKey = process.env.VAPID_PUBLIC_KEY;
const subject = 'https://gurusharan-fintech.github.io/q7m2r9v4-/';
const file = 'subscriptions.json';

if (!privateKey || !publicKey) {
  console.log('VAPID secrets not configured, skipping push.');
  process.exit(0);
}
if (!fs.existsSync(file)) {
  console.log('No subscriptions file, skipping push.');
  process.exit(0);
}
const subs = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!Array.isArray(subs) || !subs.length) {
  console.log('No subscribers yet, skipping push.');
  process.exit(0);
}

function b64url(value) {
  return Buffer.from(value).toString('base64url');
}
function vapidJwt(aud) {
  const head = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64url(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const unsigned = head + '.' + body;
  const sig = crypto.sign('sha256', Buffer.from(unsigned), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return unsigned + '.' + b64url(sig);
}

let sent = 0;
let failed = 0;
for (const item of subs) {
  const endpoint = typeof item === 'string' ? item : item && item.endpoint;
  if (!endpoint) continue;
  try {
    const token = vapidJwt(new URL(endpoint).origin);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `vapid t=${token}, k=${publicKey}`,
        'TTL': '86400',
        'Urgency': 'high',
        'Content-Length': '0'
      }
    });
    if (response.ok) sent += 1;
    else failed += 1;
    console.log('push status', response.status);
  } catch (err) {
    failed += 1;
    console.log('push failed', err.message);
  }
}
console.log(`Push complete: ${sent} accepted, ${failed} failed.`);
