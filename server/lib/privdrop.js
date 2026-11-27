'use strict';
// Di kontainer Docker proses dimulai sebagai root. Fungsi ini menyiapkan folder basis data (volume /data)
// lalu menurunkan hak akses ke pengguna biasa (RUN_AS_USER, misalnya "node") sebelum basis data dibuka.
// Tanpa RUN_AS_USER, atau bila tidak berjalan sebagai root, fungsi ini tidak melakukan apa pun.
const fs = require('node:fs');
const path = require('node:path');

function dropPrivileges(dbFile) {
  const name = process.env.RUN_AS_USER;
  if (!name || typeof process.getuid !== 'function' || process.getuid() !== 0) return;
  const row = fs.readFileSync('/etc/passwd', 'utf8').split('\n').map((l) => l.split(':')).find((f) => f[0] === name);
  if (!row) throw new Error('Pengguna ' + name + ' tidak ada di /etc/passwd');
  const uid = +row[2], gid = +row[3];
  const dir = path.dirname(dbFile);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of [dir, ...fs.readdirSync(dir).map((x) => path.join(dir, x))]) {
    try { fs.chownSync(f, uid, gid); } catch (e) { /* abaikan berkas yang tidak bisa diubah */ }
  }
  process.setgid(gid);
  process.setuid(uid);
}

module.exports = { dropPrivileges };
