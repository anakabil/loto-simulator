'use strict';
// Lapisan data LOTO Simulator: SQLite bawaan Node.js (node:sqlite), tanpa dependensi npm.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id          INTEGER PRIMARY KEY,
  pid         TEXT NOT NULL UNIQUE,              -- id publik, satu-satunya id yang keluar ke browser lain
  email       TEXT UNIQUE COLLATE NOCASE,
  email_ok    INTEGER NOT NULL DEFAULT 0,        -- 1 bila kepemilikan email terbukti (masuk dengan Google)
  google_sub  TEXT UNIQUE,
  pass_hash   TEXT,
  name        TEXT NOT NULL DEFAULT '',
  company     TEXT NOT NULL DEFAULT '',
  avatar      TEXT NOT NULL DEFAULT '{}',
  show_name   INTEGER,                           -- NULL belum memilih, 0 anonim, 1 tampil
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  last_login  INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS results (               -- rekor terbaik tiap peserta tiap misi
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission     TEXT NOT NULL,
  score       INTEGER NOT NULL,
  grade       TEXT NOT NULL,
  time        INTEGER NOT NULL,
  attempts    INTEGER NOT NULL,
  at          INTEGER NOT NULL,
  PRIMARY KEY (user_id, mission)
);
CREATE TABLE IF NOT EXISTS plays (                 -- riwayat setiap penyelesaian misi (catatan pelatihan)
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission     TEXT NOT NULL,
  score       INTEGER NOT NULL,
  grade       TEXT NOT NULL,
  time        INTEGER NOT NULL,
  attempts    INTEGER NOT NULL,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS plays_user ON plays(user_id, at);
CREATE TABLE IF NOT EXISTS resets (                -- token atur ulang kata sandi (hanya hash yang disimpan)
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS resets_user ON resets(user_id);
`;

function open(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const d = new DatabaseSync(file);
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;');
  d.exec(SCHEMA);
  const q = (sql) => d.prepare(sql);
  const now = () => Date.now();
  const newPid = () => crypto.randomBytes(9).toString('base64url');

  const S = {
    byId: q('SELECT * FROM users WHERE id = ?'),
    byEmail: q('SELECT * FROM users WHERE email = ?'),
    byGoogle: q('SELECT * FROM users WHERE google_sub = ?'),
    insEmail: q('INSERT INTO users (pid, email, pass_hash, name, created_at, updated_at, last_login) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    insGoogle: q('INSERT INTO users (pid, email, email_ok, google_sub, name, created_at, updated_at, last_login) VALUES (?, ?, 1, ?, ?, ?, ?, ?)'),
    linkGoogle: q('UPDATE users SET google_sub = ?, email_ok = 1, pass_hash = CASE WHEN email_ok = 1 THEN pass_hash ELSE NULL END, updated_at = ? WHERE id = ?'),
    profile: q('UPDATE users SET name = ?, company = ?, avatar = ?, show_name = ?, updated_at = ? WHERE id = ?'),
    setPass: q('UPDATE users SET pass_hash = ?, updated_at = ? WHERE id = ?'),
    touch: q('UPDATE users SET last_login = ? WHERE id = ?'),
    delUser: q('DELETE FROM users WHERE id = ?'),
    listUsers: q('SELECT u.id, u.pid, u.email, u.name, u.company, u.google_sub IS NOT NULL AS google, u.pass_hash IS NOT NULL AS password, u.created_at, u.last_login, (SELECT COUNT(*) FROM results r WHERE r.user_id = u.id) AS missions FROM users u ORDER BY u.created_at'),
    sesIns: q('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    sesGet: q('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?'),
    sesDel: q('DELETE FROM sessions WHERE token_hash = ?'),
    sesDelUser: q('DELETE FROM sessions WHERE user_id = ?'),
    sesPurge: q('DELETE FROM sessions WHERE expires_at <= ?'),
    resUpsert: q(`INSERT INTO results (user_id, mission, score, grade, time, attempts, at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, mission) DO UPDATE SET score = excluded.score, grade = excluded.grade, time = excluded.time, attempts = excluded.attempts, at = excluded.at
      WHERE excluded.score > results.score OR (excluded.score = results.score AND excluded.time < results.time)
         OR (excluded.score = results.score AND excluded.time = results.time AND excluded.attempts < results.attempts)`),
    playIns: q('INSERT INTO plays (user_id, mission, score, grade, time, attempts, at) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    resOf: q('SELECT mission, score, grade, time, attempts, at FROM results WHERE user_id = ?'),
    board: q(`SELECT u.pid, u.name, u.company, u.avatar, u.show_name, r.mission, r.score, r.grade, r.time, r.attempts, r.at
      FROM results r JOIN users u ON u.id = r.user_id`),
    rsIns: q('INSERT INTO resets (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    rsGet: q('SELECT u.* FROM resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash = ? AND r.expires_at > ?'),
    rsDelUser: q('DELETE FROM resets WHERE user_id = ?'),
    rsPurge: q('DELETE FROM resets WHERE expires_at <= ?'),
    emailOk: q('UPDATE users SET email_ok = 1, updated_at = ? WHERE id = ?'),
    playsAll: q(`SELECT p.at, u.email, u.name, u.company, p.mission, p.score, p.grade, p.time, p.attempts
      FROM plays p JOIN users u ON u.id = p.user_id ORDER BY p.at`),
  };

  return {
    raw: d,
    userById: (id) => S.byId.get(id),
    userByEmail: (email) => S.byEmail.get(email),
    userByGoogle: (sub) => S.byGoogle.get(sub),
    createEmailUser(email, passHash, name) {
      const t = now();
      const r = S.insEmail.run(newPid(), email, passHash, name || '', t, t, t);
      return S.byId.get(Number(r.lastInsertRowid));
    },
    createGoogleUser(email, sub, name) {
      const t = now();
      const r = S.insGoogle.run(newPid(), email, sub, name || '', t, t, t);
      return S.byId.get(Number(r.lastInsertRowid));
    },
    linkGoogle(id, sub) { S.linkGoogle.run(sub, now(), id); return S.byId.get(id); },
    saveProfile(id, p) { S.profile.run(p.name, p.company, JSON.stringify(p.avatar), p.showName ? 1 : 0, now(), id); return S.byId.get(id); },
    setPassword(id, hash) { S.setPass.run(hash, now(), id); S.sesDelUser.run(id); },
    touch(id) { S.touch.run(now(), id); },
    deleteUser(id) { S.delUser.run(id); },
    listUsers: () => S.listUsers.all(),
    sessionCreate(tokenHash, userId, days) { const t = now(); S.sesIns.run(tokenHash, userId, t, t + days * 864e5); },
    sessionUser: (tokenHash) => S.sesGet.get(tokenHash, now()),
    sessionDelete: (tokenHash) => S.sesDel.run(tokenHash),
    sessionPurge: () => { S.sesPurge.run(now()); S.rsPurge.run(now()); },
    resetCreate(tokenHash, userId, minutes) { const t = now(); S.rsDelUser.run(userId); S.rsIns.run(tokenHash, userId, t, t + minutes * 60e3); },
    // Mengambil token sekali pakai: bila sah, seluruh token milik pengguna itu langsung dihapus.
    resetTake(tokenHash) { const u = S.rsGet.get(tokenHash, now()); if (u) S.rsDelUser.run(u.id); return u || null; },
    markEmailOk(id) { S.emailOk.run(now(), id); },
    saveResult(userId, r) {
      d.exec('BEGIN');
      try {
        S.playIns.run(userId, r.mission, r.score, r.grade, r.time, r.attempts, r.at);
        S.resUpsert.run(userId, r.mission, r.score, r.grade, r.time, r.attempts, r.at);
        d.exec('COMMIT');
      } catch (e) { d.exec('ROLLBACK'); throw e; }
    },
    resultsOf: (userId) => S.resOf.all(userId),
    board: () => S.board.all(),
    playsAll: () => S.playsAll.all(),
  };
}

module.exports = { open };
