# LOTO Simulator v4.4

Simulasi orang pertama pengendalian energi berbahaya (lockout tagout) karya Nusa Safety, PT Nusa Rendra Jayatama.

Isi repositori:
- `index.html` : seluruh permainan (satu berkas, memuat three.js dari cdnjs dan font dari Google Fonts)
- `vo/`        : rekaman suara dialog (MP3, nama berkas sesuai ID naskah, misalnya PJA-001.mp3)
- `musik/`     : musik pembuka dan lima musik latar (MP3), komposisi orisinal yang disintesis untuk permainan ini
- `img/`       : gambar latar Beranda (WebP dan JPEG), dirender dari adegan 3D permainan
- `server/`    : server Node.js untuk akun (Google dan email), profil karakter, hasil misi, klasemen, dan podium
- `deploy/`    : contoh konfigurasi nginx dan layanan systemd untuk VPS tanpa Coolify
- `Dockerfile` : citra kontainer untuk Coolify atau Docker (port 8080, data di volume /data)

Tanpa server, `index.html` tetap bisa dimainkan sebagai berkas statis (mode luring): hasil hanya tersimpan di
browser, tombol Masuk tidak tampil, dan podium memakai data perangkat itu sendiri.

## Fitur akun, profil, dan podium

- Masuk dengan akun Google atau email dan kata sandi. Peserta baru langsung diarahkan ke halaman Profil.
- Profil: nama tampilan, perusahaan, karakter (7 model, 8 warna coverall, 6 warna helm) dengan pratinjau 3D.
- Pilihan tampil di klasemen dengan nama atau sebagai Peserta anonim (persetujuan eksplisit, UU No. 27 Tahun 2022).
- Podium juara 3D di Beranda, dengan pilihan misi di atasnya (klasemen umum atau Misi 01 sampai 09).
- Hasil setiap misi dikirim ke server. Bila koneksi putus, hasil disimpan di perangkat dan dikirim otomatis saat tersambung.
- Klasemen memakai data server bila tersedia, dan data perangkat bila luring.

## Tampilan, kontrol, dan grafis (v4.0)

- Kunjungan pertama: pilih perangkat (ponsel atau tablet, laptop atau PC, headset VR), lalu pembuka sinematik
  sekitar sepuluh detik yang ditutup logo LOTO Simulator dengan tulisan by Nusa Safety. Pembuka diputar satu kali tiap sesi browser dan bisa dilewati.
- Ponsel: tuas analog di kiri bawah, tombol ikon Aksi, Lari, Petunjuk, Dokumen, Prosedur, dan Info di kanan bawah.
- PC: daftar tombol pintas kecil di kiri bawah layar, radar area kerja, dan tombol Q untuk petunjuk arah.
- Kartu misi menampilkan langkah berjalan, jumlah tindakan, dan posisi checkpoint. Pita pengumuman muncul saat
  langkah selesai dan langkah baru dimulai. Petunjuk arah tidak mengurangi skor, tetapi jumlahnya tercatat di akhir.
- Grafis: material PBR dengan butiran, tonjolan, dan goresan halus, satu matahari dengan cahaya pantul, berkas cahaya
  volumetrik, dan kedalaman ruang saat percakapan. Ketiga efek kamera dapat dimatikan di Konfigurasi. Pada kualitas
  Ringan dan mode VR efek kamera tidak dijalankan. Kualitas turun otomatis bila perangkat berat.
- Personel bergerak dengan rangka tulang, melakukan aktivitas berulang, dan bibirnya mengikuti rekaman suara.

## Panah petunjuk, percakapan, dan musik (v4.1)

- Panah kuning di atas objek menandai langkah yang sedang berjalan pada setiap misi. Bila objek di luar pandangan, panah di layar menunjukkan arah dan
  jaraknya. Panah dapat dimatikan di Konfigurasi, misalnya untuk ujian.
- Percakapan: personel tampil di kiri layar, teks di kanan. Pada ponsel tegak, personel di atas dan teks di bawah.
  Ketuk atau klik di mana saja untuk melanjutkan.
- Ponsel dan tablet: Prosedur dan Info terbuka sebagai panel di sisi kiri dan tidak menutupi tombol. Ukuran teks di semua
  layar menyesuaikan tinggi layar.
- VR: panel dialog, pilihan, dokumen, dan menu diam di ruang, sehingga tombolnya dapat ditatap. Sentuhan di mana saja
  melanjutkan percakapan.
- Musik latar dipilih di Konfigurasi atau menu jeda: Pagi Ceria, Tropis Riang, Santai Sore, Petualangan, Nusantara Ceria,
  atau tanpa musik. Hanya lagu yang dipilih yang diunduh. Musik mengecil otomatis saat personel berbicara.
- Pembuka memakai musik sendiri. Browser melarang suara sebelum ada sentuhan, karena itu pengunjung lama melihat tombol
  Mulai lebih dahulu.

## Peralatan dan urutan kerja (v4.2)

Setiap misi dikaji ulang terhadap praktik pekerjaan isolasi energi di migas dan manufaktur. Jumlah langkah kini 24
sampai 36 per misi.

- Semua misi: papan APD sesuai izin kerja, papan LOTO (gembok pribadi, hasp, tag, log), kerucut dan rambu batas area,
  serta kotak kunci kelompok. Kunci disimpan di kotak sebelum serah terima dan baru diambil setelah tim menyatakan selesai.
- Misi 1: valve discharge V-101 ditutup dan dikunci, lalu uji putar singkat sebelum pompa dikembalikan ke operasi.
- Misi 2 dan 6: klem massa mesin las di dekat titik las, pemantau gas, serta uji bocor setelah blind dilepas.
- Misi 3 dan 4: blind tambahan pada nitrogen (F-305) dan air bilas (F-403), kabel bonding, tali penyelamat dan alat
  bantu napas, pemantau gas menerus, serta uji bocor.
- Misi 5: bonding truk vakum, sumbat pipa, tripod dan winch, tali penyelamat, serta pemantau gas.
- Misi 7: valve nitrogen V-710 dikunci dan diberi blind F-705, bleed hidrolik V-707 dikunci terbuka, serta uji bocor.
- Misi 8: vent udara V-802 dikunci pada posisi terbuka agar tekanan tidak terkumpul kembali.
- Misi 9: pentanahan sementara pada busbar, uji tahanan isolasi, dan uji urutan fasa sebelum beban disambung.
- Valve bleed dan vent dikunci pada posisi terbuka. Perlengkapan yang dilewati menimbulkan kejadian dengan penjelasan
  dan dasar acuannya. Checkpoint menjadi empat, ditambah satu setelah kunci disimpan di kotak kelompok.
- Rujukan utama: Permenaker 12/2015, 11/2023, 5/2018, 37/2016, dan 38/2016, PER.08/MEN/VII/2010, PUIL 2020 (SNI
  0225:2020), kemudian OSHA 29 CFR 1910.146 dan 1910.147, NFPA 70E, NFPA 51B, API RP 2009 dan 2016. Prosedur khusus
  fasilitas tetap menjadi acuan utama di lapangan.
- Simbol sembilan misi digambar ulang mengikuti objek kerjanya, dan baris klasemen di kartu misi dirapikan.

## Pembuka sinematik (v4.4)

Pembuka dirender langsung oleh mesin permainan, bukan berkas video, sehingga tajam di semua ukuran layar.

- Tiga adegan masing-masing 2,4 detik: Kenali energinya (lokasi kerja), Kunci sumbernya (sakelar diputar ke OFF lalu
  dipasangi gembok dan tag), Pastikan aman (pekerja melambai). Penutupnya logo LOTO Simulator by Nusa Safety, 3,2 detik.
- Musik `musik/pembuka.mp3` bertempo 150 ketukan per menit, enam ketukan per adegan, puncaknya jatuh saat logo tampil.
  Bila durasi adegan (`INSHOT`) diubah, musiknya perlu disesuaikan, dan angka `?v=` pada `musicGet` dinaikkan.
- Pembuka dapat dilewati dengan klik, ketukan, atau tombol apa saja, dan dapat diputar ulang dari Beranda. Pada perangkat
  dengan pengaturan kurangi gerakan, hanya logo yang tampil.

## Personel bekerja di lapangan (v4.3)

Setiap personel berjalan ke titik tugasnya, mengerjakan tugas itu, lalu kembali. Status yang sedang dikerjakan tampil di
bawah nama personel. Tugas dibaca dari keadaan misi, sehingga tetap benar setelah mengulang dari checkpoint.

- Petugas deteksi gas: berjalan ke titik ukur, mengukur tiga titik atau lapisan dengan probe, lalu menyebutkan hasilnya.
  Hasil baru tercatat setelah pembacaan selesai. Sesudah itu petugas siaga dengan detektor di area kerja.
- Fire watch: berjaga di depan titik las sambil memegang APAR sampai masa pengawasan selesai.
- Attendant: menjaga akses masuk dan mencatat entrant. Tim penyelamat memeriksa perlengkapan lalu siaga di dekat akses.
- Tim kerja: memasang gembok pribadi di kotak kunci, lalu mengerjakan tugasnya (mengelas dengan busur, percikan, dan
  tameng las, masuk lewat manhole, turun ke pit dengan tripod, atau memakai kunci pas). Laporan selesai diberikan
  setelah tim kembali, kemudian gembok pribadi dilepas dan tim menuju posisi aman.
- Penanggung jawab area memeriksa kotak kunci sebelum memberi persetujuan. Operator menuju ruang kontrol setelah menerima
  pemberitahuan. Sopir truk vakum menjaga selang selama penyedotan.
- Kotak dialog dan teksnya menyesuaikan ukuran layar laptop dan PC.

## Coolify di VPS Hostinger (loto-simulator.nusasafety.co.id)

Repositori ini sudah berisi `Dockerfile`. Di Coolify, aplikasi LOTO Simulator harus memakai build pack
Dockerfile (bukan Static), karena masuk akun, klasemen, dan podium membutuhkan server Node.js.

1. Buka https://coolify.nusasafety.co.id, pilih aplikasi LOTO Simulator, tab Configuration.
2. General: Build Pack `Dockerfile`, Ports Exposes `8080`. Health check (opsional): path `/api/health`.
3. Persistent Storage, Add, Volume Mount: nama `loto-data`, Destination Path `/data`.
   Tanpa langkah ini, akun dan hasil peserta hilang setiap kali aplikasi dideploy ulang.
4. Environment Variables:
   - `PUBLIC_ORIGIN` = `https://loto-simulator.nusasafety.co.id`
   - `SMTP_PASS` = kata sandi kotak surat admin@nusasafety.co.id (Hostinger Mail)
   - `GOOGLE_CLIENT_ID` = Client ID dari Google Cloud Console (lihat bagian di bawah), boleh menyusul
   Pengaturan SMTP lain sudah bawaan: smtp.hostinger.com port 465 SSL, pengirim admin@nusasafety.co.id.
5. Deploy, lalu periksa https://loto-simulator.nusasafety.co.id/api/health harus menampilkan `{"ok":true,...}`.
   Deploy otomatis sudah aktif: webhook GitHub (event push) mengarah ke
   `https://coolify.nusasafety.co.id/webhooks/source/github/events/manual` dengan secret yang sama seperti di
   Configuration, Webhooks pada Coolify. Setiap push ke `main` langsung dideploy ulang tanpa menekan tombol Deploy.
6. Perintah admin dijalankan dari menu Terminal kontainer di Coolify, misalnya `node admin.js users`,
   `node admin.js test-email alamat@contoh.id`, atau `node admin.js backup /data/cadangan.db`.

## Email admin (Hostinger Mail)

Tautan atur ulang kata sandi dikirim dari admin@nusasafety.co.id lewat smtp.hostinger.com (port 465, SSL).
Cukup isi `SMTP_PASS`; nilai lain dapat diubah lewat `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`,
`MAIL_FROM`, `MAIL_FROM_NAME`, dan `ADMIN_EMAIL`. Tautan berlaku 30 menit dan hanya dapat dipakai sekali.
Uji pengiriman dengan `node admin.js test-email alamat-anda@contoh.id`. Catatan DNS nusasafety.co.id sudah memuat
SPF dan DKIM Hostinger Mail, sehingga email tidak mudah masuk folder spam.

## Memasang di VPS (Ubuntu atau Debian)

Kebutuhan: Node.js 22.13 atau lebih baru (tanpa paket npm tambahan), nginx, dan domain yang mengarah ke VPS.

1. Pasang Node.js 22 LTS atau lebih baru, misalnya lewat NodeSource:
   ```
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt-get install -y nodejs nginx
   node -v
   ```
2. Ambil kode ke `/opt/loto-simulator`:
   ```
   sudo git clone https://github.com/anakabil/loto-simulator.git /opt/loto-simulator
   ```
3. Buat berkas konfigurasi server:
   ```
   sudo cp /opt/loto-simulator/server/.env.example /opt/loto-simulator/server/.env
   sudo nano /opt/loto-simulator/server/.env
   ```
   Isi minimal `PUBLIC_ORIGIN` (alamat publik, misalnya `https://loto-simulator.nusasafety.co.id`), `SMTP_PASS`, dan `GOOGLE_CLIENT_ID` (langkah di bawah).
4. Pasang layanan systemd dan nginx sesuai petunjuk di kepala berkas `deploy/loto-simulator.service` dan
   `deploy/nginx-loto-simulator.conf`, lalu pasang HTTPS dengan certbot.
5. Periksa: buka `https://alamat-anda/api/health`, harus tampil `{"ok":true,...}`.

Uji cepat di komputer sendiri tanpa nginx: `cd server && npm start`, lalu buka `http://localhost:8080`.

## Membuat Google Client ID (untuk tombol Masuk dengan Google)

1. Buka https://console.cloud.google.com, buat proyek, misalnya "LOTO Simulator".
2. Menu APIs & Services, OAuth consent screen: pilih External, isi nama aplikasi, email dukungan, dan domain
   (nusasafety.co.id). Cakupan cukup bawaan (email, profile, openid). Setelah selesai, tekan Publish app agar
   bisa dipakai semua akun Google, bukan hanya pengguna uji.
3. Menu Credentials, Create credentials, OAuth client ID, jenis Web application.
   Authorized JavaScript origins: `https://loto-simulator.nusasafety.co.id` (tambahkan `http://localhost:8080` untuk uji lokal).
   Redirect URI tidak diperlukan.
4. Salin Client ID (berakhiran `.apps.googleusercontent.com`) ke `GOOGLE_CLIENT_ID` di `server/.env`, lalu
   deploy ulang (Coolify) atau `sudo systemctl restart loto-simulator`. Client secret tidak dipakai dan tidak perlu disimpan.

## Pekerjaan admin

Jalankan dari folder `server/` sebagai pengguna layanan, misalnya `sudo -u loto npm run admin -- users`:

- `node admin.js users` : daftar akun, jumlah misi, waktu daftar dan masuk terakhir
- `node admin.js set-password <email>` : atur ulang kata sandi peserta yang lupa (semua sesinya diakhiri)
- `node admin.js delete-user <email>` : hapus akun beserta hasilnya (permintaan penghapusan data pribadi)
- `node admin.js export-plays [berkas.csv]` : riwayat setiap penyelesaian misi untuk catatan pelatihan
- `node admin.js backup [berkas.db]` : cadangan basis data yang konsisten, aman dijalankan saat server hidup

Disarankan menjadwalkan cadangan harian, misalnya lewat cron, dan menyimpannya di luar VPS.

## Memperbarui versi

```
cd /opt/loto-simulator && sudo git pull && sudo systemctl restart loto-simulator
```

## Catatan keamanan dan privasi

- Kata sandi disimpan sebagai hash scrypt; sesi memakai cookie HttpOnly, SameSite=Lax, Secure di HTTPS.
- Permintaan yang mengubah data harus berasal dari `PUBLIC_ORIGIN` yang sama (perlindungan CSRF) dan berformat JSON.
- Percobaan masuk dan pendaftaran dibatasi lajunya. Server hanya menyajikan `index.html`, `vo/*.mp3`, `musik/*.mp3`, dan `img/*`;
  berkas `.env`, basis data, dan kode server tidak bisa diunduh.
- Bila akun email belum terverifikasi lalu pemilik email asli masuk dengan Google, kata sandi lama dicabut agar
  pihak yang mendaftarkan email orang lain tidak bisa ikut masuk.
- Skor dihitung di browser lalu dikirim ke server. Server memeriksa batas wajar (misi dikenal, skor 0 sampai 100,
  durasi, percobaan) tetapi tidak bisa membuktikan skor tidak direkayasa; perlakukan klasemen sebagai alat motivasi
  pelatihan, bukan dasar penilaian kompetensi formal.

## Kredit aset

Latar Beranda dan pembuka dirender dari adegan 3D permainan ini sendiri. Musik pembuka dan musik latar adalah komposisi
orisinal yang disintesis untuk permainan ini. Huruf antarmuka memakai Fredoka dan
Nunito (SIL Open Font License 1.1), disematkan di dalam `index.html`. Huruf papan nama dan dokumen kerja memakai
Barlow dari Google Fonts (SIL Open Font License 1.1).

## Catatan mode VR

- HTTPS wajib untuk giroskop dan layar penuh.
- Buka alamatnya di Chrome Android, pilih misi, tekan Mulai di VR, lalu pasang ponsel di headset.
- Bila giroskop tidak merespons, pastikan Chrome diizinkan mengakses sensor gerak
  (Chrome > Setelan > Setelan situs > Sensor gerak).
