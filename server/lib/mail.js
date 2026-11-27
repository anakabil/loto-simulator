'use strict';
// Pengirim email SMTP minimal tanpa dependensi npm: TLS langsung (port 465) atau STARTTLS (port 587).
// Bawaan diarahkan ke Hostinger Mail dengan akun admin Nusa Safety; cukup isi SMTP_PASS di lingkungan server.
const net = require('node:net');
const tls = require('node:tls');
const os = require('node:os');
const crypto = require('node:crypto');

const ADDR_RE = /^[^\s@<>"',;:\\()[\]]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/;

function configFromEnv(env) {
  const port = +env.SMTP_PORT || 465;
  const user = String(env.SMTP_USER || 'admin@nusasafety.co.id').trim();
  const cfg = {
    host: String(env.SMTP_HOST || 'smtp.hostinger.com').trim(),
    port,
    secure: String(env.SMTP_SECURE || (port === 465 ? 'ssl' : 'starttls')).trim().toLowerCase(),
    user,
    pass: env.SMTP_PASS || '',
    from: String(env.MAIL_FROM || user).trim(),
    fromName: String(env.MAIL_FROM_NAME || 'LOTO Simulator, Nusa Safety').trim(),
    replyTo: String(env.MAIL_REPLY_TO || env.ADMIN_EMAIL || '').trim(),
  };
  cfg.enabled = !!(cfg.host && cfg.user && cfg.pass && ADDR_RE.test(cfg.from));
  return cfg;
}

// Pembaca balasan SMTP (mendukung balasan banyak baris) yang bisa berpindah soket saat STARTTLS.
class Conn {
  constructor(sock) { this.q = []; this.w = []; this.buf = ''; this.lines = []; this.err = null; this.attach(sock); }
  attach(s) {
    if (this.s) this.s.removeAllListeners('data');
    this.s = s;
    s.on('data', (d) => this.feed(d));
    s.on('error', (e) => this.fail(e));
    s.on('close', () => this.fail(new Error('Koneksi SMTP tertutup')));
  }
  feed(d) {
    this.buf += d.toString('utf8');
    let i;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).replace(/\r$/, '');
      this.buf = this.buf.slice(i + 1);
      this.lines.push(line);
      if (/^\d{3}(?: |$)/.test(line)) {
        const r = { code: +line.slice(0, 3), text: this.lines.join('\n') };
        this.lines = [];
        const w = this.w.shift();
        if (w) w.res(r); else this.q.push(r);
      }
    }
  }
  fail(e) { this.err = this.err || e; while (this.w.length) this.w.shift().rej(this.err); }
  read() {
    if (this.q.length) return Promise.resolve(this.q.shift());
    if (this.err) return Promise.reject(this.err);
    return new Promise((res, rej) => this.w.push({ res, rej }));
  }
  // label dipakai di pesan galat agar isi perintah (misalnya kredensial) tidak pernah tercetak.
  async cmd(line, expect, label) {
    if (line != null) this.s.write(line + '\r\n');
    const r = await this.read();
    if (expect && !expect.includes(r.code)) throw new Error('SMTP ' + label + ' ditolak (' + r.code + '): ' + r.text.replace(/\s+/g, ' ').slice(0, 160));
    return r;
  }
}

const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=');
const b64body = (s) => Buffer.from(String(s).replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n');

function buildMessage(cfg, m) {
  const boundary = 'loto_' + crypto.randomBytes(12).toString('hex');
  const domain = cfg.from.split('@')[1];
  const head = [
    'From: ' + (cfg.fromName ? '"' + encWord(cfg.fromName).replace(/"/g, '') + '" ' : '') + '<' + cfg.from + '>',
    'To: <' + m.to + '>',
    'Subject: ' + encWord(m.subject),
    'Date: ' + new Date().toUTCString().replace('GMT', '+0000'),
    'Message-ID: <' + crypto.randomBytes(16).toString('hex') + '@' + domain + '>',
    'MIME-Version: 1.0',
    'Auto-Submitted: auto-generated',
  ];
  if (cfg.replyTo && ADDR_RE.test(cfg.replyTo)) head.push('Reply-To: <' + cfg.replyTo + '>');
  head.push('Content-Type: multipart/alternative; boundary="' + boundary + '"');
  const part = (type, body) => '--' + boundary + '\r\nContent-Type: ' + type + '; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + b64body(body);
  return head.join('\r\n') + '\r\n\r\n' + part('text/plain', m.text) + part('text/html', m.html || m.text) + '--' + boundary + '--\r\n';
}

async function sendMail(cfg, m, tlsExtra) {
  if (!cfg.enabled) throw new Error('Pengiriman email belum dikonfigurasi (SMTP_PASS kosong).');
  if (!ADDR_RE.test(m.to)) throw new Error('Alamat email tujuan tidak valid.');
  const local = /^(localhost|127\.0\.0\.1|::1)$/.test(cfg.host);
  if (cfg.secure === 'none' && !local) throw new Error('SMTP tanpa TLS hanya diizinkan ke localhost.');
  const topts = { host: cfg.host, port: cfg.port, servername: cfg.host, minVersion: 'TLSv1.2', ...(tlsExtra || {}) };
  let sock = cfg.secure === 'ssl' ? tls.connect(topts) : net.connect({ host: cfg.host, port: cfg.port });
  const arm = (s) => s.setTimeout(20000, () => s.destroy(new Error('Waktu koneksi SMTP habis')));
  arm(sock);
  const c = new Conn(sock);
  const ehlo = String(os.hostname() || 'localhost').replace(/[^A-Za-z0-9.-]/g, '') || 'localhost';
  try {
    await c.cmd(null, [220], 'sapaan');
    let e = await c.cmd('EHLO ' + ehlo, [250], 'EHLO');
    if (cfg.secure === 'starttls') {
      if (!/STARTTLS/i.test(e.text)) throw new Error('Server SMTP tidak menawarkan STARTTLS.');
      await c.cmd('STARTTLS', [220], 'STARTTLS');
      const t = tls.connect({ ...topts, socket: sock });
      await new Promise((res, rej) => { t.once('secureConnect', res); t.once('error', rej); });
      sock = t; arm(t); c.attach(t);
      e = await c.cmd('EHLO ' + ehlo, [250], 'EHLO');
    }
    if (/AUTH[ =][^\n]*PLAIN/i.test(e.text)) {
      await c.cmd('AUTH PLAIN ' + Buffer.from('\0' + cfg.user + '\0' + cfg.pass, 'utf8').toString('base64'), [235], 'AUTH');
    } else {
      await c.cmd('AUTH LOGIN', [334], 'AUTH');
      await c.cmd(Buffer.from(cfg.user, 'utf8').toString('base64'), [334], 'AUTH (pengguna)');
      await c.cmd(Buffer.from(cfg.pass, 'utf8').toString('base64'), [235], 'AUTH (kata sandi)');
    }
    await c.cmd('MAIL FROM:<' + cfg.from + '>', [250], 'MAIL FROM');
    await c.cmd('RCPT TO:<' + m.to + '>', [250, 251], 'RCPT TO');
    await c.cmd('DATA', [354], 'DATA');
    const body = buildMessage(cfg, m).replace(/\r\n\./g, '\r\n..');
    await c.cmd(body + '\r\n.', [250], 'isi pesan');
    await c.cmd('QUIT', [221], 'QUIT').catch(() => {});
  } finally {
    try { sock.end(); } catch (e) { /* abaikan */ }
  }
}

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function resetMessage({ name, email, link, origin, minutes }) {
  const text = [
    'Halo ' + (name || 'Peserta') + ',',
    '',
    'Kami menerima permintaan untuk mengatur ulang kata sandi akun LOTO Simulator dengan email ' + email + '.',
    '',
    'Buka tautan berikut untuk membuat kata sandi baru. Tautan berlaku ' + minutes + ' menit dan hanya dapat dipakai satu kali:',
    link,
    '',
    'Bila Anda tidak meminta pengaturan ulang, abaikan email ini. Kata sandi Anda tidak berubah.',
    '',
    'Salam,',
    'Admin LOTO Simulator',
    'Nusa Safety, PT Nusa Rendra Jayatama',
    origin,
  ].join('\n');
  const html = '<!doctype html><html lang="id"><body style="margin:0;background:#eef1f4;font-family:Arial,Helvetica,sans-serif;color:#1b2430">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">'
    + '<tr><td style="background:#0e1620;padding:18px 24px;border-bottom:4px solid #f5c400;color:#ffffff;font-size:20px;font-weight:bold">LOTO Simulator</td></tr>'
    + '<tr><td style="padding:24px;font-size:15px;line-height:1.6">'
    + '<p style="margin:0 0 12px">Halo ' + escHtml(name || 'Peserta') + ',</p>'
    + '<p style="margin:0 0 12px">Kami menerima permintaan untuk mengatur ulang kata sandi akun LOTO Simulator dengan email <b>' + escHtml(email) + '</b>.</p>'
    + '<p style="margin:20px 0" align="center"><a href="' + escHtml(link) + '" style="display:inline-block;background:#f5c400;color:#1a1400;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px">Buat kata sandi baru</a></p>'
    + '<p style="margin:0 0 12px;font-size:13px;color:#5b6472">Tautan berlaku ' + minutes + ' menit dan hanya dapat dipakai satu kali. Bila tombol tidak berfungsi, salin alamat ini ke browser:<br><span style="word-break:break-all">' + escHtml(link) + '</span></p>'
    + '<p style="margin:0;font-size:13px;color:#5b6472">Bila Anda tidak meminta pengaturan ulang, abaikan email ini. Kata sandi Anda tidak berubah.</p>'
    + '</td></tr><tr><td style="padding:14px 24px;background:#f6f7f9;font-size:12px;color:#5b6472">Admin LOTO Simulator, Nusa Safety, PT Nusa Rendra Jayatama<br>' + escHtml(origin) + '</td></tr>'
    + '</table></td></tr></table></body></html>';
  return { subject: 'Atur ulang kata sandi LOTO Simulator', text, html };
}

module.exports = { configFromEnv, sendMail, buildMessage, resetMessage, ADDR_RE };
