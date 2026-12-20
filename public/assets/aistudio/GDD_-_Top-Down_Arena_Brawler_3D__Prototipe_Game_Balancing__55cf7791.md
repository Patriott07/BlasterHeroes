# GDD: Top-Down Arena Brawler 3D

**Nama kerja:** Project Brawl3D **Versi:** 0.1 (draft awal) **Tujuan:** Prototipe multiplayer lokal untuk mata kuliah Game Balancing **Stack:** Three.js (web), dibuat lewat AI Studio, LAN multiplayer

> Catatan asumsi: "gogglestudio" saya baca sebagai Google AI Studio (Build mode). Kalau maksudnya lain, bagian Arsitektur Teknis (bab 9) yang perlu disesuaikan, bagian desain lainnya tetap berlaku.

---

## 1. Ringkasan

Game arena shooter/brawler dengan karakter 3D dan kamera top-down murni (dari atas, tanpa kemiringan). Pemain bertarung di peta kecil yang simetris, memakai salah satu dari 3 arketipe karakter, dalam beberapa mode permainan berdurasi singkat (1,5 sampai 3 menit per ronde).

Game ini **bukan produk akhir**. Game ini adalah **alat uji coba balancing**: semua angka bisa diubah dari file konfigurasi, dan setiap pertandingan otomatis mencatat data untuk dianalisis di kelas.

## 2. Pilar Desain

1. **Dapat dibalans.** Setiap statistik ada di file config, bukan hardcode. Mengubah angka tidak perlu menyentuh kode gameplay.
2. **Dapat diukur.** Setiap ronde menghasilkan data CSV otomatis.
3. **Ronde singkat.** Banyak ronde dalam satu sesi playtest berarti banyak data.
4. **Mudah dibaca.** Kamera dari atas, bentuk karakter jelas dari siluetnya, efek tembakan terlihat jelas.
5. **Prototipe cepat.** Visual sederhana (low-poly/primitif) boleh. Yang penting terasa enak dan datanya bersih.

## 3. Scope dan Prioritas

| Prioritas | Isi |
| --- | --- |
| **MVP (wajib)** | 1 peta, 3 karakter, mode Duel 1v1, multiplayer LAN, config JSON, logger CSV |
| **Fase 2** | Team Match (2v2/3v3), Attack and Defend, menu pilih karakter dan mode |
| **Fase 3** | Chaos, semak (bush), ultimate/skill khusus, peta kedua |
| **Stretch** | Bot AI, replay, dashboard grafik di dalam game, skin |

Aturan pemotongan scope: kalau waktu mepet, korbankan **semak, Chaos, dan peta kedua**. Jangan korbankan **config dan logger**.

## 4. Gameplay Inti

### 4.1 Kamera

- Top-down murni (kamera menghadap lurus ke bawah), ortografis atau perspektif dengan FOV kecil.
- Kamera mengikuti pemain, dengan sedikit smoothing.
- Karakter 3D dilihat dari atas, jadi **bentuk kepala/bahu/senjata dan warna tim** harus jelas dari sudut itu.

### 4.2 Kontrol (desktop dulu)

| Aksi | Input |
| --- | --- |
| Gerak | WASD |
| Arah bidik | Mouse (karakter menghadap kursor) |
| Serang utama | Klik kiri |
| Ultimate | Spasi atau klik kanan (saat bar penuh) |
| Lihat skor | Tab |

Rencana lanjutan: dukungan joystick virtual untuk HP kalau playtest memakai perangkat berbeda.

### 4.3 Sistem Combat

- **Server-authoritative:** klien mengirim input, host yang menghitung gerakan, tembakan, dan damage.
- **Peluru:** proyektil dengan kecepatan, jarak maksimum, dan damage. Hit-detection memakai lingkaran/AABB 2D di bidang tanah (X-Z), karena game ini secara logika 2D walau tampilannya 3D.
- **Reload:** sistem amunisi ala Brawl Stars (3 peluru, isi ulang bertahap), atau cooldown sederhana. Pilih satu di awal, jangan keduanya.
- **Ultimate:** bar terisi dari damage yang diberikan, bukan dari waktu.
- **Respawn:** tergantung mode.

## 5. Karakter

Tiga arketipe untuk membentuk dinamika meta (batu-gunting-kertas lunak):

|  | Tank | Sharpshooter | Thrower |
| --- | --- | --- | --- |
| Peran | Frontliner | Sniper | Kontrol area |
| HP | 140 | 80 | 100 |
| Kecepatan gerak | 4,0 | 5,0 | 4,5 |
| Serangan utama | Semburan 5 peluru menyebar | 1 peluru lurus cepat | Lob granat ke titik tujuan |
| Damage per serangan | 8 x 5 (total 40 jika semua kena) | 30 | 35 (area) |
| Jarak | Pendek (3 unit) | Jauh (12 unit) | Menengah (8 unit), lewat tembok |
| Kecepatan peluru | 14 | 30 | 10 (waktu terbang tetap) |
| Reload (detik per peluru) | 1,2 | 1,0 | 1,6 |
| Ultimate | Dash menabrak, damage + knockback | Tembakan tembus 1 tembok | Hujan granat di area |
| Bar ultimate (damage dibutuhkan) | 120 | 100 | 100 |

**Semua angka di atas adalah placeholder.** Tugas playtest adalah menggesernya.

**Segitiga meta yang diharapkan:**

- Tank unggul menutup jarak melawan Thrower, tapi kesulitan mengejar Sharpshooter yang terus mundur.
- Sharpshooter unggul jarak jauh melawan Tank, tapi lemah kalau didekati dan kalah oleh Thrower yang memaksanya keluar posisi.
- Thrower unggul melawan target yang bersembunyi di balik tembok, tapi lemah saat Tank sudah menempel.

## 6. Mode Permainan

Semua mode memakai sistem combat dan data karakter yang sama. Yang berbeda hanya **aturan ronde** (modul mode terpisah di kode).

### 6.1 Duel (1v1)

- **Tujuan:** habiskan HP lawan.
- **Format:** best of 3 ronde, durasi ronde maksimum 90 detik.
- **Kalau waktu habis:** menang berdasarkan HP tersisa terbanyak.
- **Respawn:** tidak ada dalam ronde.
- **Fokus balancing:** matchup antar karakter 1 lawan 1, win rate per pasangan karakter.

### 6.2 Team Match (2v2 sampai 3v3)

- **Tujuan:** tim pertama mencapai 10 kill, atau tim dengan kill terbanyak saat 2,5 menit habis.
- **Respawn:** 3 detik, lokasi di sisi tim.
- **Fokus balancing:** sinergi komposisi tim (misalnya 2 Tank vs Tank + Sharpshooter), pick rate.

### 6.3 Attack and Defend

- **Tujuan:** penyerang harus menguasai titik/zona sasaran selama total 20 detik. Pembela harus mencegahnya sampai waktu habis (2 menit).
- **Giliran:** dua babak, tim bertukar peran, dan yang menyelesaikan lebih cepat menang.
- **Respawn:** penyerang respawn berkelompok tiap 8 detik, pembela tidak respawn atau respawn lambat (opsional, jadi variabel balancing).
- **Fokus balancing:** keseimbangan sisi serang vs bertahan, peran Thrower saat bertahan.

### 6.4 Chaos (mode bebas/FFA)

- **Tujuan:** kill terbanyak dalam 2 menit, semua melawan semua (4 sampai 6 pemain).
- **Pengubah acak tiap 30 detik** (contoh: peluru memantul, gerak 1,5x, damage 2x, tidak ada reload, tembok hancur).
- **Respawn:** cepat (2 detik).
- **Fokus balancing:** karakter mana yang paling diuntungkan tiap pengubah, tingkat variasi hasil.

### 6.5 Ringkasan Mode

| Mode | Pemain | Durasi | Respawn | Kondisi menang |
| --- | --- | --- | --- | --- |
| Duel | 1v1 | 90 dtk x best of 3 | Tidak | HP lawan habis |
| Team Match | 2v2 / 3v3 | 150 dtk | 3 dtk | 10 kill |
| Attack and Defend | 2v2 / 3v3 | 2 babak x 120 dtk | Bervariasi | Kuasai zona 20 dtk |
| Chaos | 4 sampai 6 FFA | 120 dtk | 2 dtk | Kill terbanyak |

## 7. Peta

- Ukuran: sekitar 40 x 40 unit, bidang datar (tidak ada gravitasi atau lompat).
- **Simetris** (cermin atau rotasi 180 derajat) supaya adil untuk analisis.
- Elemen: tembok penghalang (peluru lurus tertahan, lob melewati), zona tengah (titik sasaran/objektif), area spawn di dua sisi.
- **Semak (Fase 3):** area yang membuat pemain di dalamnya semi-transparan bagi lawan di luar semak. Disembunyikan hanya secara visual dulu, bukan secara data jaringan.
- Peta dibangun dari **array/grid atau file JSON**, bukan model 3D rumit. Ini mempermudah membuat varian peta dan menjaga simetri secara otomatis.

## 8. Visual dan Audio

- Karakter: low-poly dari bentuk primitif (kapsul, kotak, bola) dengan warna tim jelas. Model GLB sederhana boleh ditambahkan belakangan.
- Efek: garis bidik tipis, partikel sederhana saat kena, angka damage melayang.
- HUD: HP bar di atas karakter, ammo, bar ultimate, timer, skor tim.
- Audio: opsional, efek tembakan dan kena saja.

## 9. Arsitektur Teknis

### 9.1 Stack

- **Three.js** untuk render, **Vite** untuk build, **JavaScript/TypeScript**.
- **Node.js + WebSocket (ws atau Socket.IO)** sebagai server host di satu laptop.
- Klien berupa browser. Pemain lain membuka alamat IP laptop host di jaringan Wi-Fi/hotspot yang sama.

### 9.2 Struktur Folder (usulan)

```
/shared      -> logika simulasi, data karakter, aturan mode (dipakai server dan klien)
/server      -> game loop 30 tick/detik, room, logger CSV
/client      -> Three.js render, input, HUD, UI menu
/config      -> characters.json, modes.json, maps/*.json
/logs        -> hasil CSV per sesi
```

### 9.3 Model Jaringan

- Server-authoritative: klien kirim input (arah gerak, arah bidik, tombol), server mensimulasikan dan mengirim snapshot.
- Tick server 30 Hz, snapshot dikirim 20 sampai 30 Hz, klien melakukan **interpolasi** posisi pemain lain.
- Di LAN, **tidak perlu client-side prediction** pada versi awal. Tambahkan hanya kalau gerakan terasa lambat.
- Logger ditulis oleh **server**, jadi data konsisten dan tidak bergantung pada klien.

### 9.4 Arsitektur Data-Driven

- `characters.json` berisi seluruh stat (HP, speed, damage, reload, kecepatan peluru, jarak, biaya ultimate).
- `modes.json` berisi parameter mode (durasi, skor target, waktu respawn).
- Server membaca config saat membuat room. Mengubah angka cukup edit file lalu mulai ronde baru.
- Tampilkan **versi config (hash/nomor)** di HUD dan tulis di setiap baris log, supaya data tiap versi balancing bisa dipisahkan.

### 9.5 Catatan Penting untuk AI Studio

Beberapa hal yang perlu dicek di awal, karena bisa menentukan seluruh pendekatan:

1. Preview di AI Studio berjalan di sandbox, dan **server WebSocket sendiri bisa tidak bisa dijalankan** di sana.
2. Solusi paling aman: gunakan AI Studio untuk menghasilkan kode, lalu **unduh dan jalankan lokal** (npm install, npm run dev) di laptop host.
3. Alternatif tanpa server Node: **WebRTC lewat PeerJS**, dengan satu tab browser bertindak sebagai host. Lebih mudah disiapkan, tapi logger CSV harus dibuat sebagai unduhan dari browser host.

Rekomendasi: pakai server Node + WebSocket. Alasannya, penulisan CSV dan kontrol ronde jauh lebih bersih.

## 10. Sistem Data Logger

Tiga file CSV per sesi, semuanya memuat `session_id`, `config_version`, dan `timestamp`.

**matches.csv** (satu baris per ronde) `match_id, mode, map, duration_sec, winner_team, end_reason, team_a_comp, team_b_comp`

**player\_rounds.csv** (satu baris per pemain per ronde) `match_id, player_id, team, character, kills, deaths, damage_dealt, damage_taken, shots_fired, shots_hit, accuracy, ult_used, time_alive_sec, won`

**events.csv** (opsional, untuk analisis detail) `match_id, t_sec, event_type, actor_id, target_id, value, pos_x, pos_z` Jenis event: `hit`, `kill`, `ult`, `respawn`, `objective_tick`.

**Metrik turunan yang akan dihitung di spreadsheet atau Python:**

- Pick rate per karakter
- Win rate per karakter, per mode, dan per pasangan matchup
- Rata-rata durasi ronde dan sebarannya
- Damage per detik hidup, akurasi tembakan
- Heatmap posisi kill (dari events.csv)

## 11. Rencana Playtest

1. **Sesi 0 (internal):** uji teknis, pastikan logger menulis data benar.
2. **Sesi 1 (baseline):** config awal, 6 sampai 10 pemain, setiap orang main minimal 5 ronde, rotasi karakter dipaksa supaya pick rate tidak bias.
3. **Analisis:** hitung win rate dan pick rate, cari karakter yang menyimpang dari kisaran 45 sampai 55 persen.
4. **Sesi 2 (setelah penyesuaian):** ubah 1 sampai 3 angka saja per iterasi, catat alasan, bandingkan sebelum dan sesudah.
5. **Sesi 3 (meta bebas):** pemain bebas memilih karakter untuk mengamati meta alami dan perilaku pemain.

Tambahan untuk analisis perilaku pemain: kuesioner singkat setelah sesi (skala 1 sampai 5 untuk rasa adil, kesenangan, kejelasan).

## 12. Roadmap (usulan)

| Tahap | Isi | Hasil |
| --- | --- | --- |
| 1 | Three.js: 1 karakter, gerak, bidik, tembak, kamera top-down, peta | Single-player terasa enak |
| 2 | 3 karakter dari config JSON | Data-driven berjalan |
| 3 | Server Node + WebSocket, Duel 1v1 LAN | Multiplayer dasar |
| 4 | Logger CSV | Data pertama terkumpul |
| 5 | Team Match dan menu pilih karakter/mode | Variasi mode |
| 6 | Attack and Defend | Mode objektif |
| 7 | Chaos, semak, poles | Fitur tambahan |
| 8 | Uji coba internal dan perbaikan | Siap playtest kelas |

## 13. Risiko dan Mitigasi

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Terlalu banyak mode sejak awal | Tidak ada yang selesai | Kerjakan berurutan, MVP hanya Duel |
| Server tidak bisa jalan di AI Studio | Multiplayer tertunda | Ekspor dan jalankan lokal, atau PeerJS |
| Wi-Fi kampus memblokir koneksi antar perangkat (client isolation) | Playtest gagal | Siapkan hotspot HP sebagai cadangan |
| Sinkronisasi terasa patah | Pengalaman buruk | Interpolasi snapshot, turunkan jumlah objek |
| Semak dan Thrower rumit | Waktu habis | Jadikan Fase 3, versi visual saja |
| Data tidak cukup untuk grafik | Analisis lemah | Paksa rotasi karakter, jadwalkan banyak ronde |

## 14. Pertanyaan Terbuka

- Perangkat pemain saat playtest: laptop saja, atau juga HP (menentukan kontrol sentuh)?
- Sistem reload: amunisi bertahap (ala Brawl Stars) atau cooldown biasa?
- Apakah Attack and Defend memakai zona tetap atau payload bergerak?
- Apakah dosen mensyaratkan jumlah minimal karakter, mode, atau jenis grafik tertentu?
