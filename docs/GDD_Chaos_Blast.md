# Chaos Blast — Game Design Document (GDD)

> **Genre**: Top-Down 3D Arena Brawler & Game-Balancing Prototype  
> **Platform**: Web (React + Three.js + Node.js Express + WebSocket LAN Multiplayer)  
> **Referensi Skill & Angka**: Lihat dokumen terpisah [`HERO_SKILLS_AND_DAMAGE.md`](./HERO_SKILLS_AND_DAMAGE.md) (digenerate langsung dari `/config/characters.json`).

---

## 1. Visi & Tujuan Produk
**Chaos Blast** adalah prototipe arena brawler 3D top-down multipemain yang dirancang khusus untuk **iterasi game balancing cepat**. Seluruh statistik hero, skill, mode permainan, dan layout map bersifat **data-driven** melalui file JSON sehingga desainer dapat menguji perubahan angka tanpa menyentuh kode logika gameplay.

### Prinsip Desain Utama
1. **Server-Authoritative**: Klien hanya mengirim input (gerak, bidik, tembak, skill, ult, emote). Server menghitung posisi, kolisi 2D bidang X–Z, damage, cooldown, dan efek status.
2. **Telegraph & Visual Cue Jelas**: Semua skill area, dash, laser, dan ultimate memiliki indikator di tanah serta aura/halo pada hero agar mudah dibaca dari kamera atas.
3. **Iterasi Balancing Terukur**: Setiap match (kecuali Practice) otomatis mencatat CSV telemetry (event kill/damage/posisi) dan menampilkan heatmap + insight balancing cepat.

---

## 2. Core Gameplay Loop & Alur Halaman
**Alur 8-Tahap Mulus**: `Lobby → Room → Matchmaking → Hero Draft → Loading VS → Gameplay → Hasil Match → Back to Lobby` (dengan transisi animasi `motion/react` dan key art stadium/VS).

1. **Pilih Mode / Buat Room / Matchmaking**: Pemain masuk ke lobby estetik, memilih salah satu dari **15 hero (7 kelas Brawler)**, atau masuk sebagai **Spectator**.
2. **Pertempuran Arena (Top-Down 3D)**:
   - Desktop: Bergerak (**WASD / Arrow Keys**), membidik dengan kursor mouse, **Attack (LMB)**, **Skill (Q / RMB)**, **Ultimate (Spasi)**, **Emote (1–6)**.
   - Handphone / Touch: Otomatis menampilkan **Left Move Joystick**, **Attack/Aim Joystick + ammo pips**, tombol **Skill** dengan ring cooldown radial, dan tombol **Ultimate** dengan ring charge radial + animasi siap pakai.
3. **Umpan Balik Real-Time**: Kill feed, banner *First Blood / Double Kill / Triple Kill / Rampage*, **Epic Voice-Over Announcer** (trailer stinger Web Audio + kompressor dinamis + TTS volume penuh), FPS & Ping HUD.
4. **Skor & Evaluasi Akhir**: Peringkat performa individu dengan medali (**MVP, Gold, Silver, Bronze**), ringkasan damage/kill/death/assist, dan telemetri heatmap.

---

## 3. Roster & 7 Kelas Brawler (Brawl Stars Style)
- **15 Hero dalam 7 Kelas**:
  - **Damage Dealer** (2): Ember, Vex — burst/DPS tinggi untuk mencicil HP tebal & objektif.
  - **Tank** (3): Garo, Bastion, Rex — HP besar & kuat membuka jalan/menekan area.
  - **Assassin** (1): Nyx — mobilitas tinggi untuk menghabisi target empuk.
  - **Marksman** (3): Kestrel, Tala, Orion — jangkauan jauh & presisi tinggi mengontrol lane.
  - **Artillery** (2): Boomer, Fuse — menyerang melewati tembok/cover.
  - **Controller** (3): Magna, Tesla, Gale — mengatur tempo lewat slow, knockback, jebakan, deny area.
  - **Support** (1): Mira — heal, shield, buff kecepatan, sustain tim.
- Setiap hero dibangun dari **komponen modular** (`projectile`, `melee_arc`, `dash`, `area`, `shield`, `summon`, `beam`, `buff`) dan **status effect** (`slow`, `stun`, `knockback`, `pull`, `vortex`, `burn`, `marked`, `invuln`, `unstoppable`, `thorn`, `scope`, `bullet_storm`).
- Detail lengkap deskripsi, damage, cooldown, ult cost, range, radius, dan parameter setiap hero tersedia di [`HERO_SKILLS_AND_DAMAGE.md`](./HERO_SKILLS_AND_DAMAGE.md) serta menu **Heroes & Skills** di dalam aplikasi (dilengkapi popup animasi preview skill).

---

## 4. Mode Permainan (6 Mode)
Sumber konfigurasi: `/config/modes.json`.

| Mode | Pemain | Ringkasan Aturan |
| --- | --- | --- |
| **Duel 1v1** (`duel`) | 2 | Best of 3 ronde, tanpa respawn. Menang lewat eliminasi atau sisa HP tertinggi saat waktu habis. |
| **Team Match** (`team_match`) | 2–6 (2v2 / 3v3) | Pertama mencapai **10 kill** atau unggul saat waktu 2:30 habis. Respawn 3 detik. |
| **Attack & Defend** (`attack_defend`) | 2–6 | Dua babak tukar sisi. Penyerang merebut zona tengah total **20 detik**; waktu tercepat menang. |
| **Chaos FFA** (`chaos`) | 2–6 | Free-for-all dengan **mutator acak tiap 30 detik** (`ricochet`, `speed_boost`, `double_damage`, `infinite_ammo`, `destructible_walls`). |
| **Custom Lobby** (`custom`) | 2–10 (hingga 5v5) | Lobby ala ML dengan slot **Team A vs Team B**, **Spectator**, pemilihan hero bot, tingkat kesulitan AI (`easy`/`normal`/`hard`), target kill & durasi kustom, swap side, fill bots, dan **Lobby Chat**. |
| **Practice Arena** (`practice`) | 1–2 | Mode latihan solo tanpa batas waktu dengan **dummy**, **live DPS meter**, Heal instan, Full Ult, Zero Cooldown, Infinite Ammo, toggle AI dummy, tambah dummy (maks 3), dan ganti hero langsung. |

### Mode Spectator & Watch NPC vs NPC
- Pemain dapat bergabung atau berpindah ke slot **Spectator** untuk menonton pertandingan murni NPC vs NPC maupun pemain lain.
- **Director Camera**:
  - Klik roster hero di sisi layar atau tekan **1–9** untuk mengunci kamera ke hero tersebut.
  - **Auto-Director (F)** otomatis mengikuti aksi paling panas.
  - **Free Cam**: Gerakkan kamera bebas dengan **WASD** dan zoom roda mouse.
  - **Kontrol Simulasi (Host)**: Kecepatan simulasi **1× / 1.5× / 2×** dan **Pause / Resume**.

---

## 5. Map & Lingkungan
- Disimpan dalam `/config/maps/*.json` (minimal dua arena: *Crossfire Court* & *Iron Citadel*).
- Semua hitbox dinding, proyektil, area, dan posisi pemain dihitung pada bidang 2D **X–Z** demi presisi dan konsistensi server.
- Proyektil tipe **lob** (Thrower) melompati tembok menuju titik target tanpa simulasi fisika 3D berat.

---

## 6. ML-Style Custom Lobby, Emote & Voice-Over
- **Lobby Kustom**: Tampilan terbelah **Team A vs Team B** dengan penanda **VS**, kode room satu klik salin, dropdown pemilihan hero untuk tiap bot, tombol *Fill Bots* / *Swap Sides*, dan panel **Chat Lobby** real-time.
- **Emote**: 6 emote cepat di dalam match lengkap dengan efek visual di atas hero dan suara announcer.
- **Epic Voice-Over Announcer** (`src/game/voiceOver.ts`): Menggabungkan **Web Audio API** (`DynamicsCompressorNode` + master gain boost) untuk *trailer stinger* keras (war horn, sub drop, brass stab) dengan TTS terkalibrasi (bisa pilih suara, atur volume, dan tombol **Test Epic Voice** di HUD) untuk:
  - Alur match (*Match Start, Round Start, Victory, Defeat*)
  - Notifikasi kill (*First Blood, Double Kill, Triple Kill, Killing Spree, Rampage, Ace*, dll.)
  - Status pemain (*Ultimate Ready, Eliminated, Respawn*)
  - Mutator Chaos & seluruh 6 Emote.

---

## 7. Standarisasi Performa & Jaringan Online
1. **Transport Rendah Latensi**: WebSocket dengan `perMessageDeflate: false` dan `TCP_NODELAY` di server.
2. **Delta Snapshot Ringkas**: Koordinat dibulatkan 2 desimal (`r2`), data `walls`, `players`, dan `chatMessages` hanya dikirim ulang saat berubah atau dipaksa (mengurangi ukuran paket secara drastis).
3. **Pengukuran RTT Real-Time**: Ping/Pong setiap 1.5 detik menampilkan **Ping (ms)** bersama **FPS** di pojok kiri atas HUD.
4. **Decoupled Rendering (React vs Three.js)**: Snapshot 30Hz diteruskan langsung ke `ArenaEngine` tanpa memicu re-render React 30×/detik; DOM overlay hero diperbarui secara persisten tanpa `innerHTML` per frame.
5. **Optimasi GPU, Prediksi Lokal & Memori**: Pooling material proyektil (`MeshBasicMaterial` cache), cache ukuran viewport untuk menghilangkan layout reflow, penghapusan cap 12 FPS software-GL, prediksi gerak lokal tanpa *rubberbanding* agresif, lazy `RoomEnvironment` hanya pada preset High, dan throttle pengiriman input idle WebSocket (~65ms heartbeat).

---

## 8. Telemetry, Heatmap & Saran Balancing
- File CSV disimpan per match di server (kecuali mode `practice`).
- Tab **Match Telemetry** menyediakan:
  - **Ringkasan Cepat & Saran Balancing**: Insight otomatis berbasis data kill, distribusi role, dan area paling mematikan.
  - **Panduan Cara Baca Cepat** dalam bahasa sederhana.
  - **Heatmap 40×40 dengan Kuadran**: Persentase kill pada sektor `TEAM A`, `TEAM B`, `NORTH`, `SOUTH`, dan `MID`.
- Versi/hash konfigurasi selalu ditampilkan di HUD untuk memastikan semua tester berada pada build angka yang sama.

---

## 9. Kontrol Dasar
| Input | Fungsi |
| --- | --- |
| `WASD` / Panah | Gerak karakter (atau Free Cam saat Spectator) |
| Mouse | Bidik arah / target lob |
| `Klik Kiri (LMB)` | Attack (tahan untuk *charge* pada Orion) |
| `Q` / `Klik Kanan (RMB)` | Skill |
| `Spasi` | Ultimate |
| `1–6` | Emote cepat (saat bermain) / Pilih hero kamera (saat Spectator: `1–9`, `0`) |
| `F` | Toggle Auto-Director (Spectator) |
| `Scroll Mouse` | Zoom kamera (Spectator) |

---

## 10. Struktur File Utama
- `/config/characters.json` — Sumber kebenaran tunggal untuk 15 hero & kemampuan
- `/config/modes.json` — Pengaturan 6 mode permainan
- `/config/maps/*.json` — Layout rintangan & spawn point
- `/shared/types.ts` — Kontrak tipe pesan & snapshot WebSocket
- `/server.ts`, `/server/simulation.ts`, `/server/abilities.ts` — Server & simulasi authoritative
- `/src/game/ArenaEngine.ts` — Renderer Three.js, VFX, kamera director, pooling
- `/src/game/voiceOver.ts` — Voice-Over announcer
- `/src/components/` — `LobbyView`, `ArenaViewport`, `HeroesCatalog`, `SkillPreviewModal`, `TelemetryPanel`, dll.
- `/docs/GDD_Chaos_Blast.md` — Dokumen ini
- `/docs/HERO_SKILLS_AND_DAMAGE.md` — Referensi skill & angka lengkap
