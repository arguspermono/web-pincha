# Agent Governance & Execution Rules — PINCHA

> **MANDATORY PROTOCOL**: Dokumen ini mengatur cara kerja AI Agent di seluruh siklus pengembangan repositori `web-pincha`.

## 1. Aturan Emas (Golden Rules)

1. **Stick to `.docs/` (Single Source of Truth)**:
   - Seluruh struktur folder, kontrak tipe, state machine gesture, desain UI, dan perilaku fitur **WAJIB** mengikuti spesifikasi di dalam folder `.docs/`:
     - `.docs/prd.md` — Spesifikasi produk & aturan perilaku fitur.
     - `.docs/design.md` — Arsitektur teknis, diagram alir koordinat/state, dan spesifikasi UI/UX.
     - `.docs/tasks.md` — Daftar tugas, status pengerjaan, dan riwayat iterasi.
     - `.docs/agents.md` — Aturan tata kelola agen ini.

2. **Docs-First Update Sebelum Eksekusi Kode**:
   - Jika user meminta penambahan fitur baru, perubahan aturan interaksi, atau revisi perilaku yang belum tercakup atau berbeda dari isi `.docs/` saat ini:
     1. **Perbarui file relevan di `.docs/` (`prd.md`, `design.md`, `tasks.md`) TERLEBIH DAHULU**.
     2. Pastikan rancangan tertulis konsisten dengan arsitektur modular yang ada.
     3. **Baru eksekusi perubahan kode** di `src/` sesuai pembaruan `.docs/` tersebut.
     4. Tandai status penyelesaian di `.docs/tasks.md` setelah verifikasi build lulus.

---

## 2. Batas Modularitas Kode (Architecture Boundaries)

- `src/types/` — Hanya berisi definisi tipe TypeScript murni dan konstanta konfigurasi default. Dilarang mengimpor React atau DOM API.
- `src/canvas/` — Engine rendering hybrid, stroke stabilizer, manajemen layer immutable, history stack, dan exporter (`PNG`/`SVG`/`JSON`). Bebas dari dependensi MediaPipe/webcam.
- `src/gesture/` — Manajemen kamera, MediaPipe `HandLandmarker` runner, filter One-Euro/EMA, `GestureStateMachine`, dan `SpatialUiHitTester`. Tidak boleh memutasi state dokumen React secara langsung (gunakan callback terstruktur).
- `src/components/` — Komponen UI presentasional & interaktif (`Toolbar`, `Inspector`, `LayerPanel`, `GestureHud`, `CalibrationModal`).

---

## 3. Standar Kualitas & Verifikasi Wajib

Sebelum menyatakan tugas selesai pada setiap iterasi:
1. Jalankan `npm run build` (`tsc --noEmit && vite build`) dan pastikan **0 TypeScript error** serta bundle berhasil dibuat.
2. Pastikan aturan **Canvas-Scoped Pinch Gate** tidak pernah regresi (pinch dari luar canvas tidak boleh bocor menjadi stroke di dalam canvas).
3. Pastikan **Test Mode** tetap *non-destructive* (tidak pernah menyimpan coretan uji ke dokumen asli pengguna).
4. Pastikan paritas Mouse/Trackpad/Shortcut tetap berfungsi penuh saat kamera mati atau di-pause.
