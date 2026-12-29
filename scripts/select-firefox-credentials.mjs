import { createHmac, randomUUID } from 'node:crypto';
import { appendFile } from 'node:fs/promises';
import console from 'node:console';
import process from 'node:process';

// Validate credentials with a read-only request. Never print secrets or JWTs.
const { JWT_ISSUER: issuer, JWT_SECRET: secret, FIREFOX_EXTENSION_ID: guid, GITHUB_OUTPUT: output } = process.env;
if (!issuer || !secret) throw new Error('JWT_ISSUER and JWT_SECRET are required');
if (!guid) throw new Error('FIREFOX_EXTENSION_ID is required');
const name = 'JWT_ISSUER/JWT_SECRET';
if (/[\r\n]/.test(issuer + secret)) throw new Error(`${name} must not contain newlines`);
const issuedAt = Math.floor(Date.now() / 1000);
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
  iss: issuer, jti: randomUUID(), iat: issuedAt, exp: issuedAt + 60,
})}`;
const signature = createHmac('sha256', secret).update(unsigned).digest('base64url');
const response = await fetch(`https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(guid)}/`, {
  headers: { Authorization: `JWT ${unsigned}.${signature}` },
  signal: AbortSignal.timeout(30_000),
});
if (!response.ok) throw new Error(`Mozilla credential check failed: HTTP ${response.status}`);
const addon = await response.json();
if (addon.guid !== guid || !Number.isSafeInteger(addon.id) || addon.id <= 0) {
  throw new Error('Mozilla did not return the expected add-on GUID and numeric ID');
}
if (output) await appendFile(output, `id=${addon.id}\n`);
console.log(`Mozilla authentication verified using ${name}.`);

