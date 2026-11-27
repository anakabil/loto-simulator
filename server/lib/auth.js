'use strict';
// Kata sandi (scrypt), token sesi, dan verifikasi ID token Google (RS256 + JWKS), tanpa dependensi npm.
const crypto = require('node:crypto');

const SCRYPT = { N: 16384, r: 8, p: 1, len: 64, maxmem: 64 * 1024 * 1024 };

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw), salt, SCRYPT.len, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: SCRYPT.maxmem });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), h.toString('base64')].join('$');
}

// Hash tiruan agar waktu respons sama ketika email tidak terdaftar (mencegah enumerasi akun).
const DUMMY = hashPassword(crypto.randomBytes(12).toString('hex'));

function verifyPassword(pw, stored) {
  const parts = String(stored || DUMMY).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, salt, hash] = parts;
  const want = Buffer.from(hash, 'base64');
  const got = crypto.scryptSync(String(pw), Buffer.from(salt, 'base64'), want.length, { N: +N, r: +r, p: +p, maxmem: SCRYPT.maxmem });
  return crypto.timingSafeEqual(want, got) && !!stored;
}

const newToken = () => crypto.randomBytes(32).toString('base64url');
const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

// ---------------------------------------------------------------- Google Identity Services
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
let jwks = { keys: new Map(), exp: 0 };

async function googleKeys(force) {
  if (!force && jwks.exp > Date.now() && jwks.keys.size) return jwks.keys;
  const res = await fetch(JWKS_URL, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('JWKS Google tidak dapat diambil (' + res.status + ')');
  const body = await res.json();
  const m = /max-age=(\d+)/.exec(res.headers.get('cache-control') || '');
  const keys = new Map();
  for (const k of body.keys || []) {
    try { keys.set(k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })); } catch (e) { /* abaikan kunci rusak */ }
  }
  jwks = { keys, exp: Date.now() + (m ? Math.min(+m[1], 86400) : 3600) * 1000 };
  return keys;
}

const b64json = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

async function verifyGoogleIdToken(token, clientId) {
  if (!clientId) throw Object.assign(new Error('GOOGLE_CLIENT_ID belum diatur di server'), { code: 'google_off' });
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('Token Google tidak valid');
  const header = b64json(parts[0]);
  const claims = b64json(parts[1]);
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Algoritme token Google tidak dikenal');
  let keys = await googleKeys(false);
  if (!keys.has(header.kid)) keys = await googleKeys(true);
  const key = keys.get(header.kid);
  if (!key) throw new Error('Kunci token Google tidak dikenal');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, Buffer.from(parts[2], 'base64url'));
  if (!ok) throw new Error('Tanda tangan token Google tidak sah');
  const now = Math.floor(Date.now() / 1000);
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)) throw new Error('Penerbit token tidak sah');
  if (claims.aud !== clientId) throw new Error('Token Google bukan untuk aplikasi ini');
  if (!(claims.exp > now - 60)) throw new Error('Token Google kedaluwarsa');
  if (claims.iat && claims.iat > now + 300) throw new Error('Waktu token Google tidak wajar');
  if (!claims.sub) throw new Error('Token Google tanpa identitas');
  return claims;
}

module.exports = { hashPassword, verifyPassword, newToken, hashToken, verifyGoogleIdToken };
