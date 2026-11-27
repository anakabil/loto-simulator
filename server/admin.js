'use strict';
// Alat admin baris perintah LOTO Simulator.
//   node admin.js users                      daftar akun
//   node admin.js set-password <email>       atur kata sandi baru (diketik, tidak tampil di layar)
//   node admin.js delete-user <email>        hapus akun beserta seluruh hasilnya
//   node admin.js export-plays [berkas.csv]  ekspor riwayat penyelesaian misi (catatan pelatihan)
//   node admin.js backup [berkas.db]         salin cadangan basis data yang konsisten (aman saat server berjalan)
//   node admin.js test-email <alamat>        kirim email uji lewat akun SMTP admin (memeriksa SMTP_PASS)
const path = require('node:path');
const fs = require('node:fs');
const readline = require('node:readline');

for (const line of (() => { try { return fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/); } catch (e) { return []; } })()) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
  if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
}
const DB_FILE = path.resolve(process.env.DB_PATH || path.join(__dirname, 'data', 'loto.db'));
require('./lib/privdrop').dropPrivileges(DB_FILE);
const db = require('./lib/db').open(DB_FILE);
const auth = require('./lib/auth');

const [cmd, arg] = process.argv.slice(2);
const fmt = (t) => (t ? new Date(t).toISOString().replace('T', ' ').slice(0, 16) : '-');
const csv = (v) => { v = String(v == null ? '' : v); return /[";\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };

function askHidden(q) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.startsWith(q)) rl.output.write(q); };
    rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

(async () => {
  if (cmd === 'users') {
    const L = db.listUsers();
    console.log(L.length + ' akun');
    for (const u of L) console.log([u.email || '-', u.name || '-', u.company || '-', u.google ? 'google' : '', u.password ? 'sandi' : '', u.missions + ' misi', 'daftar ' + fmt(u.created_at), 'masuk ' + fmt(u.last_login)].join(' | '));
  } else if (cmd === 'set-password' && arg) {
    const u = db.userByEmail(arg.trim().toLowerCase());
    if (!u) return console.error('Akun tidak ditemukan: ' + arg);
    const p1 = await askHidden('Kata sandi baru (min. 8 karakter): ');
    const p2 = await askHidden('Ulangi kata sandi: ');
    if (p1.length < 8 || p1 !== p2) return console.error('Kata sandi tidak sama atau kurang dari 8 karakter.');
    db.setPassword(u.id, auth.hashPassword(p1));
    console.log('Kata sandi ' + u.email + ' diperbarui. Seluruh sesi lama akun ini diakhiri.');
  } else if (cmd === 'delete-user' && arg) {
    const u = db.userByEmail(arg.trim().toLowerCase());
    if (!u) return console.error('Akun tidak ditemukan: ' + arg);
    db.deleteUser(u.id);
    console.log('Akun ' + u.email + ' beserta hasil misinya dihapus.');
  } else if (cmd === 'test-email' && arg) {
    const mail = require('./lib/mail');
    const cfg = mail.configFromEnv(process.env);
    if (!cfg.enabled) return console.error('SMTP belum aktif. Isi SMTP_PASS (dan bila perlu SMTP_USER) di server/.env atau variabel lingkungan.');
    console.log('Mengirim email uji dari ' + cfg.from + ' lewat ' + cfg.host + ':' + cfg.port + ' (' + cfg.secure + ') ke ' + arg + ' ...');
    try {
      await mail.sendMail(cfg, { to: arg.trim(), subject: 'Uji email LOTO Simulator', text: 'Email uji dari server LOTO Simulator. Bila pesan ini sampai, pengaturan SMTP admin sudah benar.\n\nNusa Safety, PT Nusa Rendra Jayatama' });
      console.log('Terkirim. Periksa kotak masuk (dan folder spam) ' + arg + '.');
    } catch (e) { console.error('Gagal: ' + e.message); process.exitCode = 1; }
  } else if (cmd === 'backup') {
    const file = path.resolve(arg || 'cadangan-loto-' + new Date().toISOString().slice(0, 10) + '.db');
    if (fs.existsSync(file)) return console.error('Berkas sudah ada, pilih nama lain: ' + file);
    db.raw.prepare('VACUUM INTO ?').run(file);
    console.log('Cadangan basis data ditulis ke ' + file);
  } else if (cmd === 'export-plays') {
    const rows = db.playsAll();
    const out = '﻿' + [['Waktu (UTC)', 'Email', 'Nama', 'Perusahaan', 'Misi', 'Skor', 'Nilai', 'Durasi (detik)', 'Percobaan']]
      .concat(rows.map((r) => [fmt(r.at), r.email, r.name, r.company, r.mission, r.score, r.grade, r.time, r.attempts]))
      .map((r) => r.map(csv).join(';')).join('\r\n');
    const file = arg || 'riwayat-loto-' + new Date().toISOString().slice(0, 10) + '.csv';
    fs.writeFileSync(file, out);
    console.log(rows.length + ' baris ditulis ke ' + file);
  } else {
    console.log('Pemakaian:\n  node admin.js users\n  node admin.js set-password <email>\n  node admin.js delete-user <email>\n  node admin.js export-plays [berkas.csv]\n  node admin.js backup [berkas.db]\n  node admin.js test-email <alamat>');
  }
})();
