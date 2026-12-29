# PINCHA — Spatial Vector & Raster Hybrid Studio

Aplikasi web ilustrasi hybrid (vektor & per-layer raster compositing) dengan kontrol **hand/gesture detection real-time via webcam** menggunakan MediaPipe `HandLandmarker` (WebGL/WASM lokal) serta paritas penuh mouse/trackpad/keyboard.

## Menjalankan Aplikasi

```bash
npm install
npm run dev
```

Build produksi & strict TypeScript check:

```bash
npm run build
```

## Dokumentasi & Tata Kelola (`.docs/`)
Seluruh rancangan arsitektur dan protokol pengembangan mengacu pada folder `.docs/` sebagai *Single Source of Truth*:
- `.docs/prd.md` — Product Requirements Document
- `.docs/agents.md` — Aturan Docs-First (perbarui `.docs/` sebelum eksekusi kode baru)
- `.docs/design.md` — Desain sistem, alir koordinat mirror, state machine, dan sandbox Test Mode
- `.docs/tasks.md` — Pelacak tahapan & verifikasi tugas

## Kontrol Gesture & Aturan Pinch Gate
- **Index Tip (`8`)**: Menggerakkan Virtual Pointer (arah horizontal kanan/kiri natural secara default + tombol `Flip X` tersimpan di `localStorage` + One-Euro/EMA filter).
- **Thumb Tip (`4`) + Index Tip (`8`)**:
  - **Pinch DI DALAM Canvas (`DRAW_ACTIVE`)**: Menggambar stroke/shape, memilih objek, fill, atau eyedropper sesuai tool aktif.
  - **Pinch DI LUAR Canvas (`PINCH_UI`)**: Mengklik tombol UI, memilih swatch warna, toggle layer, atau menggeser slider range secara spatial.
  - **Strict Outside-Origin Gate**: Jika pinch dimulai di luar area canvas lalu digeser masuk ke atas canvas, status terkunci (`OUTSIDE PINCH LOCKED`) dan **tidak akan menggambar** sampai jari dilepas dan di-pinch ulang di dalam canvas.
- **Middle Tip (`12`) + Thumb Tip (`4`) (1 Tangan)** atau **Dual-Hand Pinch (2 Tangan)**: Mengaktifkan `PAN_ZOOM` tanpa mengganggu stroke aktif.
- **Non-Destructive Sandbox Test Mode**: Klik tombol **Test Mode** di bar atas untuk menguji gesture (baik via webcam maupun *Simulated Hand* `X`/`Alt` = Pinch, `C` = Pan). Seluruh coretan uji bersifat sementara (*ephemeral auto-fading ink* ~2 detik), dokumen asli dibekukan & dipulihkan utuh saat keluar dari Test Mode, sehingga coretan uji **tidak pernah tersimpan** ke canvas utama.
