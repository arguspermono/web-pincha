# Master Task Tracker — PINCHA

> Seluruh pengembangan mengikuti protokol `.docs/agents.md`: perbarui tugas & spesifikasi di `.docs/` terlebih dahulu sebelum mengeksekusi perubahan kode.

## Tahap 1 — Scaffold, Types & Hybrid Canvas Engine
- [x] Setup Vite + React + TypeScript strict + Tailwind CSS editorial workspace
- [x] Definisi skema `src/types/` (`landmarks.ts`, `tools.ts`, `document.ts`)
- [x] Implementasi `StrokeStabilizer`, manajemen `Layer`, dan `HistoryStack` (Undo/Redo)
- [x] Implementasi hybrid renderer per-layer offscreen canvas + exporter `PNG`, `SVG`, `JSON`

## Tahap 2 — Gesture Engine & Virtual Pointer
- [x] Integrasi `@mediapipe/tasks-vision` `HandLandmarker` dengan local WASM (`/mediapipe/wasm`)
- [x] Implementasi filter hybrid One-Euro + EMA 2D (`src/gesture/smoothing.ts`)
- [x] Implementasi Virtual Pointer Layer (`pointer-events-none`) + PiP webcam monitor + kerangka 21 landmark
- [x] Implementasi `CalibrationModal` 2-langkah dengan hysteresis & debounce

## Tahap 3 — Canvas-Scoped Pinch Gate & Studio UI
- [x] Implementasi `SpatialUiHitTester` berbasis `document.elementFromPoint` (klik tombol, swatch, scrub slider)
- [x] Penguncian ketat `originZone` (`OUTSIDE_CANVAS` tidak pernah bocor menggambar saat digeser masuk ke canvas)
- [x] Implementasi 10 tools ilustrasi penuh + paritas mouse/trackpad/keyboard

## Tahap 4 — Dokumentasi `.docs/`, Perbaikan Mirror, & Non-Destructive Test Mode
- [x] Buat struktur `.docs/` (`prd.md`, `agents.md`, `design.md`, `tasks.md`) sebagai Single Source of Truth + workspace rule `.agents/rules/docs-first.md`
- [x] Perbaiki arah mirror horizontal default (`mirrorX: false` agar tangan ke kanan di realita = ke kanan di web) + persistensi `localStorage` + tombol cepat `Flip X`
- [x] Refactor **Test Mode** menjadi *Non-Destructive Ephemeral Sandbox* (coretan uji menggunakan *ephemeral auto-fading test ink* dan isolasi snapshot dokumen asli agar tidak pernah tersimpan di canvas utama)
- [x] Verifikasi `tsc --noEmit` & `vite build` bebas error
