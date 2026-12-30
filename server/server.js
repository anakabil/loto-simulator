'use strict';
// LOTO Simulator, server aplikasi: menyajikan index.html, vo/, musik/, video/, dan img/, serta API akun, profil, hasil misi, dan klasemen.
// Tanpa dependensi npm. Butuh Node.js 22.13 atau lebih baru (node:sqlite).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

loadEnv(path.join(__dirname, '.env'));
const auth = require('./lib/auth');
const mail = require('./lib/mail');

const CFG = {
  port: +process.env.PORT || 8080,
  host: process.env.HOST || '127.0.0.1',
  root: path.resolve(process.env.STATIC_DIR || path.join(__dirname, '..')),
  dbFile: path.resolve(process.env.DB_PATH || path.join(__dirname, 'data', 'loto.db')),
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  origin: (process.env.PUBLIC_ORIGIN || '').trim().replace(/\/+$/, ''),
  trustProxy: process.env.TRUST_PROXY !== '0',
  cookieSecure: process.env.COOKIE_SECURE || 'auto',
  sessionDays: Math.max(1, +process.env.SESSION_DAYS || 30),
  emailSignup: process.env.ALLOW_EMAIL_SIGNUP !== '0',
};
const VERSION = '4.3';
require('./lib/privdrop').dropPrivileges(CFG.dbFile);
const db = require('./lib/db').open(CFG.dbFile);
const MAIL = mail.configFromEnv(process.env);
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || MAIL.from || '').trim();
const RESET_MINUTES = 30;

// Daftar yang sama dengan index.html (MISSIONS, AV_MODELS, AV_SUITS, AV_HELMS).
const MISSIONS = ['listrik', 'pipa', 'tangki', 'limbah', 'drainase', 'lastangki', 'petro', 'kertas', 'garmen'];
const AV = {
  model: ['man04', 'man01', 'man02', 'man03', 'girl02', 'girl03', 'girl04'],
  suit: ['blue', 'navy', 'orange', 'yellow', 'red', 'green', 'grey', 'khaki'],
  helmet: ['white', 'yellow', 'blue', 'red', 'green', 'orange'],
};
const gradeOf = (s) => (s >= 90 ? 'A' : s >= 75 ? 'B' : s >= 60 ? 'C' : 'D');
const COOKIE = 'loto_sid';

// ---------------------------------------------------------------- utilitas
function loadEnv(file) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (!m || line.trim().startsWith('#')) continue;
      const v = m[2].replace(/^(['"])(.*)\1$/, '$2');
      if (process.env[m[1]] === undefined) process.env[m[1]] = v;
    }
  } catch (e) { /* .env opsional */ }
}

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const fail = (status, code, message) => { throw new HttpError(status, code, message); };

const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'xr-spatial-tracking=(self), gyroscope=(self), accelerometer=(self), fullscreen=(self)',
};

function sendJson(res, status, obj, extra) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': body.length, ...(extra || {}) });
  res.end(body);
}

function clientIp(req) {
  if (CFG.trustProxy) {
    // X-Real-IP diisi nginx sendiri. Dari X-Forwarded-For diambil entri terakhir (yang ditambahkan proxy),
    // bukan entri pertama yang bisa dipalsukan klien untuk mengakali pembatas laju.
    if (req.headers['x-real-ip']) return String(req.headers['x-real-ip']).trim();
    const xf = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (xf.length) return xf[xf.length - 1];
  }
  return req.socket.remoteAddress || '-';
}
function reqProto(req) {
  if (CFG.trustProxy && req.headers['x-forwarded-proto']) return String(req.headers['x-forwarded-proto']).split(',')[0].trim();
  return req.socket.encrypted ? 'https' : 'http';
}
function expectedOrigin(req) { return CFG.origin || reqProto(req) + '://' + req.headers.host; }

function readJson(req, limit = 32 * 1024) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return reject(new HttpError(415, 'json_only', 'Permintaan harus berformat JSON.'));
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'too_large', 'Data terlalu besar.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(new HttpError(400, 'bad_json', 'Format JSON tidak valid.')); } });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function cookieHeader(req, value, maxAgeSec) {
  const secure = CFG.cookieSecure === '1' || (CFG.cookieSecure === 'auto' && reqProto(req) === 'https');
  return COOKIE + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAgeSec + (secure ? '; Secure' : '');
}

// Pembatas laju sederhana di memori (cukup untuk satu proses).
const RL = new Map();
function limited(key, max, windowMs) {
  const t = Date.now();
  let e = RL.get(key);
  if (!e || e.reset < t) { e = { n: 0, reset: t + windowMs }; RL.set(key, e); }
  e.n++;
  return e.n > max;
}
setInterval(() => { const t = Date.now(); for (const [k, e] of RL) if (e.reset < t) RL.delete(k); }, 60e3).unref();

const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const normEmail = (s) => String(s || '').trim().toLowerCase();
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

function parseAvatar(s) { try { const a = typeof s === 'string' ? JSON.parse(s) : s; return a && typeof a === 'object' ? a : {}; } catch (e) { return {}; } }
function publicUser(u) {
  const avatar = parseAvatar(u.avatar);
  const showName = u.show_name === null || u.show_name === undefined ? null : !!u.show_name;
  return {
    pid: u.pid, email: u.email, name: u.name, company: u.company, avatar, showName,
    providers: { google: !!u.google_sub, password: !!u.pass_hash },
    complete: u.name.length >= 2 && u.company.length >= 2 && AV.model.includes(avatar.model) && showName !== null,
  };
}
function meBody(u) {
  return { user: publicUser(u), results: db.resultsOf(u.id).map((r) => ({ m: r.mission, s: r.score, g: r.grade, t: r.time, a: r.attempts, d: r.at })) };
}

function currentUser(req) {
  const tok = parseCookies(req)[COOKIE];
  if (!tok || tok.length > 100) return null;
  return db.sessionUser(auth.hashToken(tok)) || null;
}
function requireUser(req) { const u = currentUser(req); if (!u) fail(401, 'login_required', 'Sesi berakhir. Silakan masuk kembali.'); return u; }

function startSession(req, res, user) {
  const tok = auth.newToken();
  db.sessionCreate(auth.hashToken(tok), user.id, CFG.sessionDays);
  db.touch(user.id);
  res.setHeader('Set-Cookie', cookieHeader(req, tok, CFG.sessionDays * 86400));
}

let boardCache = null;
const boardDirty = () => { boardCache = null; };

// ---------------------------------------------------------------- API
const API = {
  'GET /api/health': () => ({ ok: true, version: VERSION }),

  'GET /api/config': () => ({ googleClientId: CFG.googleClientId, emailSignup: CFG.emailSignup, mail: MAIL.enabled && !!CFG.origin, adminEmail: ADMIN_EMAIL, version: VERSION }),

  // Lupa kata sandi: jawaban selalu sama agar tidak bisa dipakai menebak email terdaftar.
  'POST /api/auth/forgot': async (req) => {
    if (!MAIL.enabled) fail(503, 'mail_off', 'Pengiriman email belum diaktifkan. Hubungi admin pelatihan' + (ADMIN_EMAIL ? ' di ' + ADMIN_EMAIL : '') + '.');
    // Tautan dibangun dari PUBLIC_ORIGIN, bukan header Host, agar tidak bisa diarahkan ke situs lain.
    if (!CFG.origin) fail(503, 'origin_off', 'PUBLIC_ORIGIN belum diatur di server, tautan atur ulang tidak dapat dibuat.');
    const b = await readJson(req);
    const email = normEmail(b.email);
    if (!EMAIL_RE.test(email)) fail(400, 'email', 'Alamat email tidak valid.');
    if (limited('fg:' + clientIp(req), 10, 3600e3) || limited('fe:' + email, 3, 3600e3)) fail(429, 'rate', 'Terlalu banyak permintaan. Coba lagi dalam satu jam.');
    const u = db.userByEmail(email);
    if (u) {
      const tok = auth.newToken();
      db.resetCreate(auth.hashToken(tok), u.id, RESET_MINUTES);
      const msg = mail.resetMessage({ name: u.name, email: u.email, link: CFG.origin + '/#reset=' + tok, origin: CFG.origin, minutes: RESET_MINUTES });
      mail.sendMail(MAIL, { to: u.email, ...msg }).then(
        () => console.log('[email] tautan atur ulang dikirim ke ' + u.email),
        (e) => console.error('[email] gagal mengirim ke ' + u.email + ': ' + e.message));
    }
    return { ok: true, message: 'Bila email itu terdaftar, tautan untuk membuat kata sandi baru sudah dikirim. Periksa kotak masuk dan folder spam. Tautan berlaku ' + RESET_MINUTES + ' menit.' };
  },

  'POST /api/auth/reset': async (req, res) => {
    if (limited('rs:' + clientIp(req), 20, 900e3)) fail(429, 'rate', 'Terlalu banyak percobaan. Coba lagi nanti.');
    const b = await readJson(req);
    const pw = String(b.password || ''), tok = String(b.token || '');
    if (pw.length < 8 || pw.length > 128) fail(400, 'password', 'Kata sandi minimal 8 karakter.');
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(tok)) fail(400, 'token', 'Tautan atur ulang tidak valid. Minta tautan baru.');
    const u = db.resetTake(auth.hashToken(tok));
    if (!u) fail(400, 'token', 'Tautan atur ulang tidak valid, sudah dipakai, atau kedaluwarsa. Minta tautan baru.');
    db.setPassword(u.id, auth.hashPassword(pw)); // juga mengakhiri semua sesi lama
    db.markEmailOk(u.id); // menerima email membuktikan kepemilikan alamatnya
    const nu = db.userById(u.id);
    startSession(req, res, nu);
    return meBody(nu);
  },

  'GET /api/me': (req) => { const u = currentUser(req); return u ? meBody(u) : { user: null, results: [] }; },

  'POST /api/auth/register': async (req, res) => {
    if (!CFG.emailSignup) fail(403, 'signup_off', 'Pendaftaran dengan email ditutup oleh admin.');
    if (limited('reg:' + clientIp(req), 10, 3600e3)) fail(429, 'rate', 'Terlalu banyak pendaftaran dari jaringan ini. Coba lagi nanti.');
    const b = await readJson(req);
    const email = normEmail(b.email), pw = String(b.password || ''), name = clean(b.name, 60);
    if (!EMAIL_RE.test(email)) fail(400, 'email', 'Alamat email tidak valid.');
    if (pw.length < 8 || pw.length > 128) fail(400, 'password', 'Kata sandi minimal 8 karakter.');
    if (name.length < 2) fail(400, 'name', 'Nama lengkap belum diisi.');
    const ex = db.userByEmail(email);
    if (ex) fail(409, 'exists', ex.google_sub && !ex.pass_hash ? 'Email ini terdaftar lewat Google. Silakan masuk dengan Google.' : 'Email sudah terdaftar. Silakan masuk.');
    const u = db.createEmailUser(email, auth.hashPassword(pw), name);
    startSession(req, res, u);
    return meBody(u);
  },

  'POST /api/auth/login': async (req, res) => {
    const b = await readJson(req);
    const email = normEmail(b.email), pw = String(b.password || '');
    if (limited('li:' + clientIp(req), 30, 900e3) || limited('le:' + email, 8, 900e3)) fail(429, 'rate', 'Terlalu banyak percobaan masuk. Tunggu 15 menit lalu coba lagi.');
    const u = EMAIL_RE.test(email) ? db.userByEmail(email) : null;
    const ok = auth.verifyPassword(pw, u && u.pass_hash);
    if (!u || !ok) {
      if (u && !u.pass_hash && u.google_sub) fail(401, 'use_google', 'Akun ini memakai Google. Silakan masuk dengan Google.');
      fail(401, 'bad_login', 'Email atau kata sandi salah.');
    }
    startSession(req, res, u);
    return meBody(u);
  },

  'POST /api/auth/google': async (req, res) => {
    if (limited('g:' + clientIp(req), 30, 900e3)) fail(429, 'rate', 'Terlalu banyak percobaan masuk. Coba lagi nanti.');
    const b = await readJson(req);
    let claims;
    try { claims = await auth.verifyGoogleIdToken(b.credential, CFG.googleClientId); }
    catch (e) { fail(e.code === 'google_off' ? 503 : 401, e.code || 'google', e.code === 'google_off' ? 'Masuk dengan Google belum diaktifkan di server.' : 'Verifikasi Google gagal: ' + e.message); }
    const email = claims.email && claims.email_verified ? normEmail(claims.email) : null;
    let u = db.userByGoogle(claims.sub);
    if (!u && email) {
      const ex = db.userByEmail(email);
      // Google membuktikan kepemilikan email. Bila akun email belum terverifikasi, kata sandinya dicabut
      // agar pihak yang mungkin mendaftarkan email orang lain tidak bisa ikut masuk.
      if (ex) u = db.linkGoogle(ex.id, claims.sub);
    }
    if (!u) {
      if (!email) fail(400, 'no_email', 'Akun Google tidak memberikan email terverifikasi.');
      u = db.createGoogleUser(email, claims.sub, clean(claims.name, 60));
    }
    startSession(req, res, u);
    return meBody(u);
  },

  'POST /api/auth/logout': async (req, res) => {
    const tok = parseCookies(req)[COOKIE];
    if (tok) db.sessionDelete(auth.hashToken(tok));
    res.setHeader('Set-Cookie', cookieHeader(req, '', 0));
    return { ok: true };
  },

  'PUT /api/profile': async (req) => {
    const u = requireUser(req);
    const b = await readJson(req);
    const name = clean(b.name, 60), company = clean(b.company, 80);
    const a = b.avatar || {};
    if (name.length < 2) fail(400, 'name', 'Nama tampilan minimal 2 karakter.');
    if (company.length < 2) fail(400, 'company', 'Perusahaan atau instansi belum diisi.');
    if (!AV.model.includes(a.model) || !AV.suit.includes(a.suit) || !AV.helmet.includes(a.helmet)) fail(400, 'avatar', 'Pilihan karakter tidak dikenal.');
    if (typeof b.showName !== 'boolean') fail(400, 'consent', 'Pilih apakah nama Anda ditampilkan di klasemen.');
    const nu = db.saveProfile(u.id, { name, company, avatar: { model: a.model, suit: a.suit, helmet: a.helmet }, showName: b.showName });
    boardDirty();
    return meBody(nu);
  },

  'DELETE /api/account': async (req, res) => {
    const u = requireUser(req);
    db.deleteUser(u.id);
    boardDirty();
    res.setHeader('Set-Cookie', cookieHeader(req, '', 0));
    return { ok: true };
  },

  'POST /api/results': async (req) => {
    const u = requireUser(req);
    if (limited('r:' + u.id, 120, 3600e3)) fail(429, 'rate', 'Terlalu banyak kiriman hasil. Coba lagi nanti.');
    const b = await readJson(req);
    const list = Array.isArray(b.results) ? b.results.slice(0, 50) : [b];
    const t = Date.now();
    let saved = 0;
    for (const r of list) {
      const mission = String(r.m || r.mission || '');
      const score = Math.round(+r.s), time = Math.round(+r.t), attempts = Math.round(+r.a || 1);
      if (!MISSIONS.includes(mission) || !(score >= 0 && score <= 100) || !(time >= 1 && time <= 86400) || !(attempts >= 1 && attempts <= 999)) continue;
      const d = +r.d;
      const at = d > t - 60 * 864e5 && d < t + 300e3 ? Math.round(d) : t;
      db.saveResult(u.id, { mission, score, grade: gradeOf(score), time, attempts, at });
      saved++;
    }
    if (!saved) fail(400, 'result', 'Data hasil misi tidak valid.');
    boardDirty();
    return { ok: true, saved, results: meBody(u).results };
  },

  'GET /api/leaderboard': () => {
    if (!boardCache) {
      boardCache = {
        at: Date.now(),
        rows: db.board().map((r) => {
          const show = r.show_name === 1;
          return { u: r.pid, n: show ? r.name : 'Peserta anonim', c: show ? r.company : '', anon: !show, av: parseAvatar(r.avatar), m: r.mission, s: r.score, g: r.grade, t: r.time, a: r.attempts, d: r.at };
        }),
      };
    }
    return boardCache;
  },
};

// ---------------------------------------------------------------- berkas statis (hanya index.html, vo/*.mp3, musik/*.mp3, video/*.mp4, dan img/*)
const STATIC = { index: null };
function indexFile() {
  const file = path.join(CFG.root, 'index.html');
  const st = fs.statSync(file);
  if (!STATIC.index || STATIC.index.mtime !== st.mtimeMs) {
    const raw = fs.readFileSync(file);
    STATIC.index = { mtime: st.mtimeMs, raw, gz: zlib.gzipSync(raw, { level: 9 }), etag: '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"' };
  }
  return STATIC.index;
}

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { ...BASE_HEADERS, Allow: 'GET, HEAD' }); return res.end(); }
  if (pathname === '/' || pathname === '/index.html') {
    const f = indexFile();
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, { ...BASE_HEADERS, ETag: f.etag }); return res.end(); }
    const gz = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
    const body = gz ? f.gz : f.raw;
    res.writeHead(200, { ...BASE_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ETag: f.etag, Vary: 'Accept-Encoding', 'Content-Length': body.length, ...(gz ? { 'Content-Encoding': 'gzip' } : {}) });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }
  const im = /^\/img\/([A-Za-z0-9_-]{1,60})\.(webp|jpg|png)$/.exec(pathname);
  if (im) {
    const file = path.join(CFG.root, 'img', im[1] + '.' + im[2]);
    let st;
    try { st = fs.statSync(file); } catch (e) { return notFound(res); }
    res.writeHead(200, { ...BASE_HEADERS, 'Content-Type': { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' }[im[2]], 'Cache-Control': 'public, max-age=2592000', 'Content-Length': st.size });
    return req.method === 'HEAD' ? res.end() : fs.createReadStream(file).pipe(res);
  }
  const m = /^\/(?:(vo|musik)\/([A-Za-z0-9_-]{1,40}\.mp3)|(video)\/([A-Za-z0-9_-]{1,40}\.mp4))$/.exec(pathname);
  if (m) {
    const file = path.join(CFG.root, m[1] || m[3], m[2] || m[4]);
    let st;
    try { st = fs.statSync(file); } catch (e) { return notFound(res); }
    const head = { ...BASE_HEADERS, 'Content-Type': m[3] ? 'video/mp4' : 'audio/mpeg', 'Cache-Control': 'public, max-age=604800', 'Accept-Ranges': 'bytes' };
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
    if (range && (range[1] || range[2])) {
      let start = range[1] ? +range[1] : st.size - +range[2];
      let end = range[1] && range[2] ? +range[2] : st.size - 1;
      if (start < 0) start = 0;
      if (start >= st.size || end < start) { res.writeHead(416, { ...head, 'Content-Range': 'bytes */' + st.size }); return res.end(); }
      end = Math.min(end, st.size - 1);
      res.writeHead(206, { ...head, 'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size, 'Content-Length': end - start + 1 });
      return req.method === 'HEAD' ? res.end() : fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...head, 'Content-Length': st.size });
    return req.method === 'HEAD' ? res.end() : fs.createReadStream(file).pipe(res);
  }
  return notFound(res);
}
function notFound(res) { res.writeHead(404, { ...BASE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Tidak ditemukan'); }

// ---------------------------------------------------------------- server
const server = http.createServer(async (req, res) => {
  let pathname;
  try { pathname = new URL(req.url, 'http://x').pathname; } catch (e) { return notFound(res); }
  if (!pathname.startsWith('/api/')) {
    try { return serveStatic(req, res, pathname); } catch (e) { console.error('[statis]', e); return notFound(res); }
  }
  const handler = API[req.method + ' ' + pathname];
  try {
    if (!handler) fail(404, 'not_found', 'Alamat API tidak dikenal.');
    if (req.method !== 'GET') {
      // Perlindungan CSRF: permintaan yang mengubah data harus datang dari asal yang sama.
      const origin = req.headers.origin;
      if (origin && origin !== expectedOrigin(req)) fail(403, 'origin', 'Asal permintaan tidak diizinkan.');
    }
    const out = await handler(req, res);
    if (!res.headersSent) sendJson(res, 200, out);
  } catch (e) {
    if (e instanceof HttpError) return sendJson(res, e.status, { error: e.code, message: e.message });
    console.error('[api]', req.method, pathname, e);
    sendJson(res, 500, { error: 'server', message: 'Terjadi kesalahan di server.' });
  }
});

setInterval(() => { try { db.sessionPurge(); } catch (e) { console.error('[sesi]', e); } }, 3600e3).unref();

if (require.main === module) {
  // HOST=:: mendengarkan IPv4 dan IPv6 sekaligus (pemeriksaan kesehatan Coolify memakai "localhost" yang bisa
  // mengarah ke ::1). Bila IPv6 tidak tersedia di mesin, otomatis kembali ke 0.0.0.0.
  server.once('error', (e) => {
    if (CFG.host === '::' && (e.code === 'EAFNOSUPPORT' || e.code === 'EADDRNOTAVAIL')) {
      console.warn('IPv6 tidak tersedia, server mendengarkan di 0.0.0.0');
      CFG.host = '0.0.0.0';
      server.listen(CFG.port, CFG.host);
    } else throw e;
  });
  server.listen(CFG.port, CFG.host, () => {
    console.log('LOTO Simulator ' + VERSION + ' berjalan di http://' + (CFG.host.includes(':') ? '[' + CFG.host + ']' : CFG.host) + ':' + CFG.port);
    console.log('  berkas statis : ' + CFG.root);
    console.log('  basis data    : ' + CFG.dbFile);
    console.log('  masuk Google  : ' + (CFG.googleClientId ? 'aktif' : 'nonaktif (GOOGLE_CLIENT_ID kosong)'));
    console.log('  daftar email  : ' + (CFG.emailSignup ? 'aktif' : 'nonaktif'));
    console.log('  email admin   : ' + (MAIL.enabled ? MAIL.from + ' lewat ' + MAIL.host + ':' + MAIL.port + ' (' + MAIL.secure + ')' : 'nonaktif (SMTP_PASS kosong)') + (MAIL.enabled && !CFG.origin ? ', PUBLIC_ORIGIN belum diatur' : ''));
  });
}

module.exports = { server, CFG };
