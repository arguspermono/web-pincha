# System Architecture & Technical Design — PINCHA

## 1. Struktur Direktori Wajib

```text
web-pincha/
├── .docs/
│   ├── prd.md          # Product Requirements Document
│   ├── agents.md       # Docs-first governance & coding guardrails
│   ├── design.md       # Technical architecture & spatial UX design
│   └── tasks.md        # Iterative task backlog & verification log
├── public/
│   └── mediapipe/wasm/ # Local client-side MediaPipe WASM binaries
└── src/
    ├── types/          # landmarks.ts, tools.ts, document.ts
    ├── canvas/         # engine.ts, stabilizer.ts, layers.ts, history.ts, exporters.ts
    ├── gesture/        # cameraManager.ts, handTracker.ts, smoothing.ts, stateMachine.ts, uiHitTester.ts
    ├── components/     # Toolbar.tsx, Inspector.tsx, LayerPanel.tsx, GestureHud.tsx, CalibrationModal.tsx
    ├── App.tsx         # Studio workspace & sandbox coordinator
    └── main.tsx
```

---

## 2. Pipeline Koordinat & Arah Mirror Horizontal

Banyak driver webcam laptop/virtual camera modern di Windows mengeluarkan frame yang sudah *pre-mirrored* (tangan bergerak ke kanan di dunia nyata menghasilkan `x` menuju `1.0`), sementara sebagian sensor UVC mentah menghasilkan `x` menuju `0.0`.

- **Default**: `mirrorX = false` (mempertahankan `x` langsung sehingga pada kamera user yang pre-mirrored, gerakan tangan ke kanan di realita bergerak ke **kanan** di layar web).
- **Override & Persistensi**: Pengaturan `CalibrationConfig` (termasuk `mirrorX`, threshold pinch, dan smoothing) disimpan di `localStorage` (`pincha.calibration.v2`). Tombol **Flip X** tersedia langsung di Top Bar, header PiP monitor, serta di dalam `CalibrationModal`.
- **Sinkronisasi 3-Titik**:
  1. `GestureStateMachine`: `effectiveX = calibration.mirrorX ? 1 - indexTip.x : indexTip.x`
  2. `GestureHud` `<video>`: class `-scale-x-100` aktif jika dan hanya jika `calibration.mirrorX === true`
  3. `GestureHud` `<canvas>` skeleton: `mapX(nx) = mirrorX ? (1 - nx) * w : nx * w`
  4. `buildSimulatedHandFrame`: selalu memetakan `normX` kursor 1:1 ke koordinat layar akhir terlepas dari nilai `mirrorX`.

```mermaid
flowchart LR
  Cam["Webcam / Simulated Frame"] --> Flip["Horizontal Transform (mirrorX)"]
  Flip --> Margin["Active Margin Map (0.08..0.92 -> 0..1)"]
  Margin --> Filter["One-Euro + EMA Filter"]
  Filter --> HitTest["SpatialUiHitTester.isPointStrictlyInsideCanvas"]
  HitTest --> Gate["GestureStateMachine Pinch Gate"]
```

---

## 3. Diagram State Machine Gesture

```mermaid
stateDiagram-v2
  [*] --> IDLE
  IDLE --> HOVER_UI: Pointer keluar area canvas
  HOVER_UI --> IDLE: Pointer masuk area canvas
  IDLE --> DRAW_ACTIVE: Pinch ON (origin = INSIDE_CANVAS)
  DRAW_ACTIVE --> IDLE: Pinch OFF (>= pinchExitRatio)
  HOVER_UI --> PINCH_UI: Pinch ON (origin = OUTSIDE_CANVAS)
  PINCH_UI --> PINCH_UI: Geser masuk canvas (blockedOutsidePinchEntry = true, DILARANG menggambar)
  PINCH_UI --> HOVER_UI: Pinch OFF di luar canvas
  PINCH_UI --> IDLE: Pinch OFF di dalam canvas
  IDLE --> PAN_ZOOM: Middle+Thumb Pinch / Dual-Hand Pinch
  HOVER_UI --> PAN_ZOOM: Middle+Thumb Pinch / Dual-Hand Pinch
  PAN_ZOOM --> IDLE: Pinch Pan dilepas
```

---

## 4. Arsitektur Non-Destructive Sandbox Test Mode

Agar **Test Mode** murni berfungsi untuk pengujian (baik menggunakan **Simulated Hand** tanpa kamera maupun latihan **Webcam Gesture** nyata) tanpa pernah menyimpan coretan ke kanvas karya pengguna:

1. **Snapshot Isolation (`savedHistoryBeforeTestRef`)**:
   - Saat user mengaktifkan **Test Mode** (`testMode = true`):
     - State `history` asli (`past`, `present`, `future`) dibekukan ke `savedHistoryBeforeTestRef`.
     - Jika webcam sedang mati, `simulateHand` otomatis aktif (`X`/`Alt` = Pinch, `C` = Pan). Jika webcam sedang menyala, user dapat menguji cubitan tangan nyata langsung di dalam sandbox Test Mode.
   - Saat user mematikan **Test Mode**:
     - `history` dikembalikan utuh dari `savedHistoryBeforeTestRef`, `draftItem` dibersihkan, dan buffer `ephemeralTestItems` dikosongkan.
2. **Ephemeral Auto-Dissolving Test Ink (`__ephemeral_test_layer__`)**:
   - Selama **Test Mode** aktif, `draftItem` maupun item yang selesai digambar (`path`, `shape`, `fill`, `eraser`) dirender pada offscreen buffer terpisah `__ephemeral_test_layer__` dan **TIDAK pernah dimasukkan ke `doc.layers` asli**.
   - Setiap goresan uji memudar otomatis antara `1400ms–2200ms` lalu terhapus sendiri (serta tersedia tombol `Clear` instan di banner Test Mode).
   - Fungsi export (`PNG`, `SVG`, `JSON`) selalu membaca `savedHistoryBeforeTestRef.current?.present ?? doc`, sehingga hasil export dijamin 100% bebas dari coretan Test Mode.

---

## 5. Hybrid Vector & Per-Layer Raster Rendering

- Setiap `Layer` dirender ke *offscreen `<canvas>`* tersendiri sebelum dikompositkan ke kanvas utama sesuai `layer.opacity`.
- Goresan `eraser` dijalankan dengan `globalCompositeOperation = 'destination-out'` di dalam offscreen canvas layer tersebut, sehingga penghapus hanya melubangi tinta pada layer aktif tanpa merusak warna kertas artboard maupun layer di bawahnya.
- Pada saat export ke **SVG**, setiap layer yang memiliki stroke `eraser` otomatis menghasilkan elemen `<mask>` SVG sehingga hasil vektor identik secara visual dengan tampilan raster kanvas.
