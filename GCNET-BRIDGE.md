# Dokumentasi Integrasi Bridge: GC Net Booking & gcnet-server

Dokumen ini menjadi panduan teknis dan operasional satu pintu untuk jembatan komunikasi 2 arah antara aplikasi web **GC Net Booking** (Next.js + Supabase + Vercel) dan software billing lokal **GC Net Billing** (`gcnet-server` + `gcnet-client`, Rust + SQLite + Slint di LAN warnet).

---

## 0. Peran Masing-Masing Sistem & Batas Tanggung Jawab

Kedua aplikasi dirancang saling melengkapi dengan pembagian peran yang tegas agar tidak tumpang tindih. Analogi sederhananya: **GC Net Booking** adalah resepsionis online di depan pintu, sedangkan **GC Net Billing** adalah ruang mesin fisik yang menyalakan, menghitung waktu, dan mengunci komputer di dalam warnet.

### Peran GC Net Booking (Web Cloud — Vercel & Supabase)
- **Portal Antrean & Booking Online:** Menangani daftar tunggu pemain saat PC penuh, pilihan paket durasi, serta urutan giliran otomatis (`Urutan 1`, `Antre #2`, dst).
- **Pembayaran Online QRIS & Bukti Bayar:** Mengelola transaksi Midtrans Production, verifikasi status lunas otomatis lewat webhook, pengiriman invoice email, dan generator struk resmi PNG.
- **Informasi Publik & Komunikasi Member:** Menampilkan status live ketersediaan PC, estimasi waktu kosong, lokasi warnet, aturan main, akun member web, serta chat privat 1 lawan 1 antara member dan kasir.
- **Remote Companion Mobile (`/companion`):** Dashboard HP operator untuk memantau sisa waktu seluruh bilik dari ruangan terpisah, menandai PC `Maintenance`, dan mengirim perintah remote (`unlock`, `add_time`, `stop`, `lock`) ke kasir.

### Peran GC Net Billing / `gcnet` (Desktop LAN — PC Kasir & 11 Bilik)
- **Kontrol Fisik Bilik (`gcnet-client`):** Menjalankan lock screen anti-kill (Windows Service + Watchdog), membuka layar saat sesi dimulai, menghitung mundur timer di layar pemain, memberi peringatan suara, mengunci otomatis saat waktu habis, dan mematikan PC yang nganggur (`idle_shutdown_min`).
- **Mesin Billing & Timer Otoritatif (`gcnet-server`):** Menjadi satu-satunya sumber kebenaran sisa waktu bermain tiap bilik secara detik-demi-detik (`Engine`), tetap jalan 100 persen di LAN walaupun internet warnet sedang mati.
- **Operasional Kasir Harian Lokal:** Mencatat transaksi tunai/paket di meja kasir, login akun member & kupon di lock screen bilik, kasir kantin/POS (makanan, minuman, stok), void transaksi, log sistem, dan backup database lokal (`gcnet.db`).

### Peta Source of Truth (Siapa Pemegang Data Utama)

| Domain Data | Pemegang Utama (Source of Truth) | Arah Sinkronisasi |
| --- | --- | --- |
| Sisa waktu main & status aktif/kosong PC | **GC Net Billing (`gcnet-server`)** | Push ke Web Booking tiap 4 detik |
| Status `Maintenance` PC (sedang rusak/ganti unit) | **2 Arah (Hub Maintenance Box <-> Supabase `pcs`)** | Delta perubahan dikirim lewat `maintenance_changes`; state aktif ditarik lewat `maintenance_pcs` |
| Antrean booking, urutan giliran & pembayaran QRIS | **GC Net Booking (Supabase) -> Hub 1-Click Seat** | Antrean aktif ditarik lewat `sync.bookings`; kasir klik "Mulai Booking" -> unlock PC & konfirmasi lewat `POST /api/gcnet-bridge/bookings/seat` |
| Perintah kontrol PC dari HP (`/companion`) | **GC Net Booking -> `gcnet-server`** | Web menaruh antrean di `pc_commands`, `gcnet-server` mengeksekusi & melapor hasil |
| Transaksi kasir fisik & lock screen bilik | **GC Net Billing (`gcnet.db`)** | Lokal LAN (tetap jalan meski offline) |
| Katalog & stok POS / Etalase F&B | **2 Arah (Supabase `inventory` <-> Hub `pos_products`)** | Endpoint `POST /api/gcnet-bridge/inventory` + `inventory_ledger` idempoten & `inventory_apply_delta` atomik (termasuk modal, isi pack, harga bundle) |
| Akun staff, role, & otentikasi shift | **GC Net Booking (Supabase `staff`) -> Hub `staff`** | Pull berkala lewat `GET /api/gcnet-bridge/staff` (`hub_pass_hash` offline-first) + fallback verifikasi online `POST /api/gcnet-bridge/staff/verify` (sekaligus backfill hash offline) |
| Paket billing & spesifikasi/urutan PC | **GC Net Booking (Supabase `pakets`, `pcs`) -> Hub `packages`, `workstations`** | Pull berkala lewat `GET /api/gcnet-bridge/catalog` (paket reguler + happy hour/jam tertentu, urutan `order`, dan `specs` hardware PC) |
| Obrolan member & rekap harian kasir | **2 Arah (`chat_messages` <-> Hub Chat, Hub Rekap -> `logs`)** | Pull/balas chat lewat `/api/gcnet-bridge/chat` tiap 30d; upsert ringkasan harian idempoten (`rekap-hub-YYYY-MM-DD`) lewat `POST /api/gcnet-bridge/rekap` tiap 5m |
| Akun member, saldo deposit, & riwayat top-up | **Terpadu (Web Booking <-> `gcnet-server`, Aktif)** | Endpoint `/api/gcnet-bridge/members` + tabel `member_ledger` idempoten 2 arah (`source: 'web' | 'hub'`), `active_pc_id` anti double-spend, `bilik_pass_hash` offline-first |

### Aturan cocok (sejak 27 Des 2026)

- **Paket:** Hub mengirim harga dan hari. Paket dicocokkan lewat id, lalu durasi atau jam yang sama persis; nama di web tetap. Paket yang tidak ada pasangannya dibuat baru. Paket khusus tambah waktu tidak dikirim. Paket yang dihapus di Hub tidak otomatis hilang dari web.
- **PC:** Hub hanya memperbarui spesifikasi PC yang sudah ada di web. PC baru ditambah lewat `/data-pc`. Urutan tampil milik web.
- **Etalase:** item bernama sama ditautkan, lalu harga dan stok ikut Hub. Hub yang etalasenya masih kosong diisi dari web.
- **Member:** hanya member yang punya akun web yang dikirim ke web. Saldo tidak ditimpa selama ada top-up web yang belum diterima Hub.
- **Staff:** Hub hanya memperbarui akun yang sudah ada, dan tidak pernah menyentuh `owner` atau `super_admin`.
- **Booking:** paket jam tertentu berakhir di jam tutupnya. Booking yang dibayar online tercatat sebagai QRIS di Hub. Laporan duduk yang gagal terkirim diulang otomatis.
- **Kunci edit di web:** selama Hub tersambung dalam 7 hari terakhir (`settings.hub_synced_at`), harga, stok, dan kasir di web ditolak dengan HTTP 409. Nama paket dan hapus paket tetap bisa. Balik ke billing lama: kosongkan kolom itu, perintahnya ada di `migrations/020_hub_lock.sql`.
- **Password PC:** member membuatnya di `/member`, berlaku di Hub sekitar 1 menit kemudian. Yang terakhir mengganti yang menang, baik member di web maupun admin di Hub. Hub tidak pernah mengirim hash password ke web.
- **Username kembar:** akun web tidak ditautkan ke member lokal hanya karena username sama. Hub melewatinya dan mencatatnya di log.
- **Migrasi:** `016` sampai `020` wajib aktif sebelum web di-deploy.
- **Top-up web:** migrasi `023_member_topups.sql` wajib jalan sebelum web di-deploy. Web menjual paket member dan nominal dari etalase yang dikirim Hub (`settings.member_shop`); yang lunas masuk `member_ledger.pack` dan jadi paket plus pemasukan QRIS di Hub.

### Siapa yang jadi patokan (keputusan 27 Des 2026)

Kalau tabel di atas berbeda dengan daftar ini, daftar ini yang berlaku.

- **Hub:** sisa waktu, sesi, transaksi, rekap, harga dan jadwal paket, harga dan stok barang, saldo member.
- **Web:** booking dan pembayaran online, pendaftaran akun member, akun login web, nama paket yang tampil, daftar dan urutan PC publik.
- **Dua arah:** maintenance, chat, password PC.

### Visi Member & Saldo Terpadu (Berlaku untuk Booking & Billing)
Member tidak dipisah antara "member web" dan "member warnet". Satu akun member berlaku penuh di kedua sisi:
- **Satu Saldo Serbaguna:** Saldo member bisa diisi lewat **QRIS Midtrans di `/member`** maupun **tunai di meja kasir `gcnet-server`**, lalu bisa dipakai untuk membayar antrean booking online atau otomatis terpakai saat login di lock screen PC bilik.
- **Konversi Rupiah vs Detik:** Di Supabase saldo tercatat dalam satuan Rupiah (`members.balance`), sedangkan di `gcnet.db` billing memakai satuan detik (`members.balance_secs`) berbasis tarif per jam (`hourly_rate`). Pada Fase 2 sinkronisasi member, konversi dan mutasi akan dicatat lewat **ledger idempoten** agar top-up atau potongan tidak pernah ganda.
- **Offline-First di Bilik:** Member yang mendaftar di web (termasuk lewat Google) dapat mengatur username & password/PIN khusus bilik yang hash-nya disinkronkan ke `gcnet.db`, sehingga tetap bisa login di bilik walaupun internet warnet sedang putus.
- **Anti Double-Spend:** Saat member sedang aktif bermain di bilik (`gcnet-server`), pemakaian saldo di web dijaga agar tidak bisa dibelanjakan ganda sampai sesi selesai atau saldo terkunci sinkron.

---

## 1. Arsitektur Umum

Karena `gcnet-server` berjalan di PC kasir di belakang NAT/router lokal tanpa IP publik, jembatan ini menggunakan pola **outbound polling 2 arah adaptif** (12 detik saat ada sesi aktif, 30 detik saat semua PC idle) dengan **delta-only sync** agar sangat hemat kuota Vercel dan Supabase Free. Tidak diperlukan port forwarding, ngrok, atau Cloudflare Tunnel.

```mermaid
flowchart LR
    subgraph LAN["LAN Warnet (PC Kasir)"]
        SRV["gcnet-server (Rust)\nEngine + Hub + SQLite"]
        CLI["gcnet-client\n(11 PC Bilik via WebSocket)"]
        SRV <-->|"WS :9100\nUnlock / Tick / Lock"| CLI
    end

    subgraph CLOUD["Vercel + Supabase (gcnethub.vercel.app)"]
        SYNC["POST /api/gcnet-bridge/sync\n(x-bridge-token)"]
        ACK["POST /api/gcnet-bridge/ack\n(x-bridge-token)"]
        CMDAPI["GET & POST /api/pc-commands\n(Admin Auth)"]
        DB[("Supabase Postgres\npcs · settings · pc_commands")]
        SYNC <--> DB
        ACK --> DB
        CMDAPI <--> DB
    end

    subgraph HP["HP Operator"]
        MOB["GC Hub Mobile\n(/companion)"]
    end

    SRV -->|"1. Push delta timer (12d aktif / 30d idle)"| SYNC
    SYNC -->|"2. Response bawa pending commands"| SRV
    SRV -->|"3. Eksekusi & lapor done/failed"| ACK
    MOB <-->|"4. Kirim perintah & pantau status"| CMDAPI
```

### Alur Kerja Satu Siklus (Adaptif 12 Detik / 30 Detik + Delta-Only)
1. **Arah 1 (Delta Timer Live):** `gcnet-server` mengumpulkan sisa waktu seluruh workstation dari `Engine` + `Db` (`(secs + 59) / 60`, `0` jika idle), lalu hanya mengirim PC yang menitnya berubah ke `POST /api/gcnet-bridge/sync` (resync penuh tiap 10 menit atau saat koneksi pulih). Saat tidak ada menit yang berubah, payload `pcs` dikirim `{}` sehingga tidak ada write sia-sia dan tidak ada spam Supabase Realtime.
2. **Piggyback Perintah:** Dalam response HTTP yang sama, Vercel mengembalikan hingga 20 perintah `pending` terlama dari tabel `public.pc_commands` setelah lebih dulu menandai perintah yang lebih tua dari 5 menit sebagai `expired`.
3. **Arah 2 (Eksekusi Remote):** Untuk tiap perintah (`unlock`, `add_time`, `stop`, `lock`), `gcnet-server` mengeksekusi langsung ke `Engine` dan mengirim sinyal WebSocket ke `gcnet-client`, lalu melaporkan hasil ke `POST /api/gcnet-bridge/ack`.
4. **Refresh Instan:** Jika ada minimal satu perintah yang berhasil dieksekusi, `gcnet-server` langsung mengirim satu kali push delta timer tambahan tanpa menunggu siklus berikutnya supaya tampilan HP langsung terbarui.

---

## 2. Pemisahan Jalur Sementara vs Permanen

Jalur watcher GBilling sengaja dipisahkan dari jalur `gcnet-server` agar proses transisi bersih dan mudah dibongkar saat GBilling pensiun.

| Aspek | Jalur Sementara (GBilling) | Jalur Permanen (gcnet-server) |
| --- | --- | --- |
| Pengirim | `scripts/GCWatcher.exe` (C# tray app) | `crates/gcnet-server/src/bridge.rs` (built-in Rust) |
| Endpoint Sync | `POST /api/pc-sync` | `POST /api/gcnet-bridge/sync` |
| Endpoint Ack | Tidak ada (1 arah saja) | `POST /api/gcnet-bridge/ack` |
| Header Auth | `x-sync-token` | `x-bridge-token` |
| Env Token | `PC_SYNC_TOKEN` | `GCNET_BRIDGE_TOKEN` (fallback ke `PC_SYNC_TOKEN`) |
| Kemampuan | Push timer sisa PC saja | Push timer sisa PC + remote control 2 arah |

> [!WARNING]
> Jangan menjalankan `GCWatcher.exe` bersamaan dengan bridge `gcnet-server` yang aktif. Keduanya sama-sama menulis ke kolom `expected_empty_time` dan `status` di tabel `public.pcs`, sehingga timer akan saling timpa.

---

## 3. Skema Database Supabase

Migrasi: `migrations/015_pc_commands.sql` (sudah diterapkan di Supabase project `wbuqekmigjqnrtxwkgjx`).

### Tabel `public.pc_commands`
| Kolom | Tipe | Keterangan |
| --- | --- | --- |
| `id` | `BIGSERIAL PRIMARY KEY` | ID unik perintah |
| `pc_id` | `TEXT NOT NULL` | ID PC target dalam format lowercase, contoh `pc-momo` |
| `action` | `TEXT NOT NULL` | Salah satu dari `unlock`, `add_time`, `stop`, `lock` |
| `minutes` | `INTEGER NOT NULL DEFAULT 0` | Durasi menit (`1..1440` untuk `unlock`/`add_time`, `0` untuk `stop`/`lock`) |
| `price` | `INTEGER NOT NULL DEFAULT 0` | Nominal Rupiah (`0..5000000`) untuk pencatatan transaksi kasir di `gcnet-server` |
| `note` | `TEXT NOT NULL DEFAULT ''` | Label singkat paket/catatan, maksimal 80 karakter |
| `status` | `TEXT NOT NULL DEFAULT 'pending'` | `pending`, `done`, `failed`, atau `expired` |
| `result_message` | `TEXT` | Pesan hasil eksekusi dari `gcnet-server` atau pesan timeout |
| `created_by` | `TEXT NOT NULL DEFAULT 'operator'` | Aktor pembuat perintah |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | Waktu perintah dibuat |
| `executed_at` | `TIMESTAMPTZ` | Waktu perintah selesai, gagal, atau kedaluwarsa |

### Index & Keamanan RLS
- **Partial Index:** `idx_pc_commands_pending_created` pada `(created_at ASC) WHERE status = 'pending'` agar polling dari `gcnet-server` sangat ringan saat antrean kosong.
- **History Index:** `idx_pc_commands_pc_created` pada `(pc_id, created_at DESC)`.
- **RLS:** `ENABLE ROW LEVEL SECURITY` tanpa policy untuk `anon` maupun `authenticated`. Hanya `supabaseAdmin` (`service_role`) di Next.js API Route yang bisa membaca atau menulis tabel ini.

---

## 4. Kontrak API

### 4.1 `POST /api/gcnet-bridge/sync`
Dipanggil otomatis oleh `gcnet-server` tiap 4 detik.

- **Header Wajib:** `x-bridge-token: <GCNET_BRIDGE_TOKEN>`
- **Request Body:**
```json
{
  "pcs": {
    "pc-bino": 120,
    "pc-momo": 45,
    "pc-iyoo": 0
  }
}
```
  - Nilai `> 0`: status PC diupdate ke `occupied` dengan `expected_empty_time = now + minutes * 60000`.
  - Nilai `0`: status PC diupdate ke `available` dengan `expected_empty_time = null`.
  - PC yang berstatus `maintenance` di Supabase **tidak akan ditimpa** oleh sync.
  - Objek `pcs: {}` (kosong) tetap diterima jika belum ada workstation yang terdaftar di `gcnet.db`.
- **Response `200 OK`:**
```json
{
  "ok": true,
  "updated": 3,
  "commands": [
    {
      "id": 12,
      "pc_id": "pc-momo",
      "action": "unlock",
      "minutes": 60,
      "price": 4000,
      "note": "1 Jam"
    }
  ]
}
```

### 4.2 `POST /api/gcnet-bridge/ack`
Dipanggil oleh `gcnet-server` segera setelah mengeksekusi satu perintah.

- **Header Wajib:** `x-bridge-token: <GCNET_BRIDGE_TOKEN>`
- **Request Body:**
```json
{
  "id": 12,
  "status": "done",
  "message": "PC-MOMO dibuka 1 Jam (Rp 4.000)"
}
```
  - `status` hanya menerima `"done"` atau `"failed"`.
  - Update bersifat atomik dengan syarat `WHERE id = $1 AND status = 'pending'` agar ack ganda tidak menimpa status akhir.
- **Response `200 OK`:** `{ "ok": true, "updated": true }`

### 4.3 `POST /api/pc-commands` dan `GET /api/pc-commands`
Dipanggil oleh UI operator di **GC Hub Mobile** (`/companion`). Wajib lolos `isAdminRequest(req)` (sesi login admin/OP).

- **Create (`POST`):**
```json
{
  "pc_id": "pc-momo",
  "action": "unlock",
  "minutes": 60,
  "price": 4000,
  "note": "1 Jam"
}
```
  - Menolak `unlock` dengan `409 Conflict` jika PC sedang berstatus `maintenance`.
  - Mencatat aktivitas operator ke `logActivity`.
  - Mengembalikan `201 Created` dengan `{ "ok": true, "command": { ... } }`.
- **Poll Status (`GET`):**
  - `GET /api/pc-commands?id=12` mengembalikan `{ "ok": true, "command": { ... } }`.
  - `GET /api/pc-commands?pc_id=pc-momo&limit=5` mengembalikan riwayat perintah terbaru untuk PC tersebut.

---

## 5. Konvensi Penamaan PC

`gcnet-server` menormalisasi nama workstation lokal lewat fungsi `normalize_pc_id()` di `bridge.rs` sebelum mengirim ke Vercel maupun saat mencocokkan `pc_id` dari perintah masuk:

- Semua huruf dijadikan lowercase.
- Karakter selain huruf/angka diganti `-` dan dirapikan.
- Jika belum diawali `pc-`, otomatis ditambahkan prefix `pc-`.

| Nama di `gcnet-server` | Hasil `pc_id` di Web Booking |
| --- | --- |
| `PC-Bino` | `pc-bino` |
| `MOMO` | `pc-momo` |
| `PC  OSCARDINO` | `pc-oscardino` |
| `pc-ruby` | `pc-ruby` |

**Daftar 11 `pc_id` aktif di GC Net Booking:**
`pc-bino`, `pc-iyoo`, `pc-love`, `pc-mokiya`, `pc-momo`, `pc-moya`, `pc-oscardino`, `pc-ruby`, `pc-ruru`, `pc-tom`, `pc-yubi`.

Pastikan nama workstation yang mendaftar di `gcnet-server` cocok dengan daftar di atas setelah dinormalisasi.

---

## 6. Konfigurasi & Keamanan

### Variabel Environment di Vercel (`GC Net Booking`)
| Variabel | Sifat | Keterangan |
| --- | --- | --- |
| `GCNET_BRIDGE_TOKEN` | Disarankan (Secret) | Token khusus jalur `/api/gcnet-bridge/*`. Jika belum diisi, sistem otomatis fallback ke `PC_SYNC_TOKEN`. |
| `PC_SYNC_TOKEN` | Sudah ada (Secret) | Token jalur sementara `/api/pc-sync` untuk `GCWatcher.exe`. |

### Konfigurasi di `gcnet-server`
Prioritas pembacaan konfigurasi (dibaca ulang otomatis tiap 4 detik tanpa perlu restart):
1. Tabel SQLite `settings` di `gcnet.db` (diisi lewat Tab **Pengaturan Server** -> kartu **Jembatan Web Booking (GC Hub)**):
   - `bridge_url` (default `https://gcnethub.vercel.app`)
   - `bridge_token`
2. Fallback ke Environment Variable Windows:
   - `GCNET_BRIDGE_URL`
   - `GCNET_BRIDGE_TOKEN` (atau `PC_SYNC_TOKEN`)

Jika token kosong, modul bridge berdiri dalam mode nonaktif secara halus tanpa spam error.

### Ringkasan Pengamanan
- Perbandingan token di server menggunakan `crypto.timingSafeEqual` dengan pengecekan panjang buffer.
- Semua perintah remote hanya bisa dibuat oleh operator terautentikasi (`isAdminRequest`), bukan publik.
- Perintah `pending` otomatis kedaluwarsa setelah 5 menit (`COMMAND_TTL_MS = 300_000`) untuk mencegah eksekusi tertunda yang membahayakan saat server baru menyala kembali.
- Tombol **Hentikan Sesi** di `/companion` memakai konfirmasi 2 kali tap untuk mencegah salah pencet di layar sentuh.

---

## 7. Peta File Lintas Repo

### Repo `GC Net Booking` (`C:\Users\Galang\Documents\Project App\GC Net Booking`)
- `migrations/015_pc_commands.sql` — Skema tabel `public.pc_commands`, index, dan RLS.
- `src/lib/pc-bridge.ts` — Validator input perintah, validator ack, helper TTL 5 menit, dan `bridgeTokenOk()`.
- `src/lib/pc-sync.ts` — Parser body sync (`allowEmpty` option) dan kalkulasi `expected_empty_time`.
- `src/app/api/gcnet-bridge/sync/route.ts` — Endpoint sync 2 arah khusus `gcnet-server`.
- `src/app/api/gcnet-bridge/ack/route.ts` — Endpoint laporan hasil eksekusi dari `gcnet-server`.
- `src/app/api/pc-commands/route.ts` — Endpoint admin untuk kirim perintah & polling status dari HP.
- `src/app/companion/page.tsx` — UI **GC Hub Mobile** termasuk panel **Kontrol Remote Billing**.
- `src/app/api/pc-sync/route.ts` — Jalur sementara khusus `GCWatcher.exe` (GBilling).
- `scripts/test-midtrans.mjs` — Unit test otomatis termasuk `pc-bridge helpers OK`.

### Repo `gcnet` (`C:\Users\Galang\Documents\Project App\gcnet`)
- `crates/gcnet-server/Cargo.toml` — Dependensi `serde`, `serde_json`, dan `reqwest` (`native-tls` Windows SChannel).
- `crates/gcnet-server/src/bridge.rs` — Loop background 4 detik, `normalize_pc_id`, eksekutor perintah (`unlock`, `add_time`, `stop`, `lock`), dan unit test.
- `crates/gcnet-server/src/main.rs` — Spawn task `bridge::run_loop`, sinkronisasi status bridge ke UI, dan handler `on_save_bridge_settings`.
- `crates/gcnet-server/ui/manager.slint` — Kartu **Jembatan Web Booking (GC Hub)** di Tab 6 (Pengaturan Server).

---

## 8. Panduan Cutover dari GBilling ke gcnet-server

1. **(Opsional tapi disarankan)** Buat env var `GCNET_BRIDGE_TOKEN` acak baru di Vercel (`production`) lalu redeploy, atau gunakan dulu nilai `PC_SYNC_TOKEN` yang sudah ada.
2. Tutup `GCWatcher.exe` dari system tray Windows dan nonaktifkan autostart-nya agar tidak bentrok.
3. Jalankan `gcnet-server` di PC kasir, buka tab **Pengaturan Server**.
4. Pada kartu **Jembatan Web Booking (GC Hub)**, pastikan URL mengarah ke `https://gcnethub.vercel.app`, tempel token bridge, lalu klik **Simpan Bridge**.
5. Tunggu maksimal 4 detik hingga indikator di pojok kanan kartu berubah menjadi `Tersambung (X PC · sinkron HH:MM:SS)`.
6. Buka `/companion` di HP, tap satu PC kosong untuk uji tombol **Buka 1 Jam**, lalu uji **+30m** dan **Hentikan Sesi**.
7. Setelah `gcnet-server` stabil penuh menggantikan GBilling, jalur sementara bisa dibersihkan dengan menghapus `src/app/api/pc-sync/route.ts` dan `scripts/GCWatcher.exe`.

---

## 9. Verifikasi & Troubleshooting

### Perintah Uji Mandiri
```powershell
# Di folder GC Net Booking
npm test
npm run build

# Di folder gcnet
cargo test -p gcnet-server
```

### Troubleshooting Cepat
| Gejala | Penyebab Utama | Solusi |
| --- | --- | --- |
| Status bridge `Gagal sinkron: HTTP 401` | Token di `gcnet-server` tidak cocok dengan `GCNET_BRIDGE_TOKEN` / `PC_SYNC_TOKEN` di Vercel | Cek ulang token tanpa spasi berlebih lalu klik **Simpan Bridge** |
| Perintah gagal: `PC pc-xxx belum terdaftar di gcnet-server` | PC bilik belum pernah connect ke `gcnet-server` atau nama komputernya beda | Pastikan `gcnet-client` di bilik sudah connect sekali agar terdaftar di `workstations`, dan namanya sesuai konvensi `PC-NAMA` |
| Perintah gagal: `PC-XXX sedang offline` saat aksi `lock` | Koneksi WebSocket bilik sedang putus atau PC mati | Cek status online PC di grid `gcnet-server` |
| Perintah di HP selalu mentok `Masih antre` lalu `expired` | `gcnet-server` mati, token kosong, atau PC kasir tidak punya koneksi internet | Cek status di Tab Pengaturan Server pada `gcnet-server` |
| Timer di web melompat-lompat / berubah sendiri | `GCWatcher.exe` masih menyala bersamaan dengan `gcnet-server` | Matikan `GCWatcher.exe` dari tray |

---

## 10. Roadmap Pengembangan Lanjutan

- **Fase 2 — Sinkronisasi Member & Saldo Terpadu (Prioritas Utama):**
  - Top-up saldo member via Midtrans QRIS di `/member` dengan idempotency key.
  - Sinkronisasi 2 arah akun member (username, hash password/PIN bilik, status lock) dan mutasi saldo antara Supabase dan `gcnet.db` lewat ledger agar top-up web langsung bisa dipakai login di bilik, dan top-up tunai kasir / sisa main bilik langsung terbarui di web.
  - Guard anti-double-spend saat akun member sedang aktif di bilik.
- **Auto-Unlock dari Data Booking:** Menambahkan tombol atau hook di `/data-booking` agar klik **Konfirmasi Masuk** otomatis mengirim perintah `unlock` sesuai durasi paket booking ke `public.pc_commands`.
- **Sinkronisasi Daftar Paket & Harga:** Menyamakan daftar paket di `gcnet.db` dengan tabel `pakets` di Supabase.
