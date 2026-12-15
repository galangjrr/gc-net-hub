---
name: GC Net Hub
description: Portal booking dan manajemen warnet GC Net dengan palet Tokyo Light dan Tokyo Night seragam dengan gcnet desktop.
colors:
  bg-light: "#eeeff4"
  panel-light: "#fbfbfd"
  soft-light: "#e3e5ee"
  line-light: "#d5d8e4"
  ink-light: "#343b58"
  muted-light: "#565c78"
  rail-light: "#e3e5ee"
  accent-light: "#34548a"
  on-accent-light: "#ffffff"
  marka-light: "#f0b400"
  red-light: "#b3341f"
  red-soft-light: "#f2e3e2"
  bg-dark: "#1a1b26"
  panel-dark: "#24283b"
  soft-dark: "#2f3449"
  line-dark: "#3b4261"
  ink-dark: "#c0caf5"
  muted-dark: "#9aa5ce"
  rail-dark: "#16161e"
  accent-dark: "#7aa2f7"
  on-accent-dark: "#16161e"
  marka-dark: "#e0af68"
  red-dark: "#f7768e"
  red-soft-dark: "#4a364a"
  periwinkle-soft: "#a9c4fb"
  sky-pastel: "#a8dcf5"
  blush-pastel: "#f0cde0"
typography:
  sans: "Nunito, system-ui, sans-serif"
  mono: "Geist Mono, ui-monospace, monospace"
rounded:
  tile: "8px"
  control: "8px"
  card: "12px"
  pill: "9999px"
---

# Design System: GC Net Hub

Sumber kebenaran desain diseragamkan dengan `gcnet/assets/DESIGN.md` agar aplikasi web booking dan aplikasi desktop kasir menjadi satu keluarga visual yang utuh.

## Prinsip Utama
1. **Default Tokyo Light, opsional Tokyo Night**: Latar cerah `#eeeff4` dan panel `#fbfbfd` sebagai default agar bersih, segar, dan ramah dibaca di siang maupun malam. Pengguna dapat beralih ke Tokyo Night `#1a1b26` lewat tombol tema di sidebar.
2. **Satu Aksen Utama**: Biru `#34548a` pada Light dan `#7aa2f7` pada Dark menjadi aksen utama untuk CTA, item navigasi aktif, dan angka penting. Marka kuning `#f0b400` khusus untuk focus ring dan penanda terpilih.
3. **Identitas Kucing Pastel**: Memanfaatkan aset vektor resmi `public/gcnet/brand/` dan `public/gcnet/icons/` dengan monogram GC bertelinga kucing palet Pastel Periwinkle, Sky Blue, dan Blush.
4. **Anti Jaggies**: Semua logo, wordmark, dan ikon wajib merujuk file SVG vektor asli. Aset raster seperti avatar kucing 256px, ilustrasi empty state 512px, dan kartu QRIS 520x680 selalu ditampilkan pada ukuran 2x atau lebih kecil dari dimensi aslinya agar tajam di layar biasa maupun HiDPI.
5. **Tipografi**: Nunito untuk seluruh antarmuka, Geist Mono dengan `tabular-nums` untuk harga, timer, dan metrik.
