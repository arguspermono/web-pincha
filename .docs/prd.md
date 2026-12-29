# Product Requirements Document (PRD) — PINCHA Spatial Studio

> **Status**: Active Single Source of Truth  
> **Version**: 1.1.0  
> **Last Updated**: 2026-12-30

## 1. Visi Produk
**PINCHA** adalah aplikasi web ilustrasi berbasis **vektor & raster hybrid** (terinspirasi dari *Adobe Illustrator*, *Procreate*, dan *ibisPaint*) yang dilengkapi kontrol **spatial hand/gesture detection real-time via webcam** (terinspirasi dari interaksi spatial pada `nathanys.site/interactive/`), dengan paritas penuh untuk input mouse, trackpad, stylus, dan shortcut keyboard.

Tujuan utama interaksi:
- User mengarahkan jari telunjuk (`Index Tip #8`) ke kamera untuk menggerakkan pointer virtual secara natural (gerakan tangan ke kanan di dunia nyata = pointer bergerak ke kanan di layar).
- User melakukan *pinch* (`Thumb Tip #4` + `Index Tip #8`) di **luar canvas** untuk mengklik/menggeser kontrol UI, dan *pinch* di **dalam canvas** untuk menggambar.
- **Aturan Ketat (Canvas-Scoped Pinch Gate)**: Pinch-to-draw **HANYA** aktif bila cubitan dimulai di dalam area canvas yang tidak tertutup elemen UI.

---

## 2. Kebutuhan Fungsional (Functional Requirements)

### FR-01 — Kontrol Kamera, Arah Mirror Natural, & Smoothing
1. **Arah Horizontal Natural**:
   - Secara default, gerakan tangan ke **kanan** di dunia nyata harus menggerakkan Virtual Pointer dan preview PiP ke **kanan** di layar web (`mirrorX: false` untuk stream kamera yang sudah pre-mirrored oleh driver/OS, serta tombol toggle **Flip X / Mirror** 1-klik yang tersimpan otomatis di `localStorage` untuk kamera raw sensor UVC).
   - Transformasi horizontal wajib sinkron 100% di tiga titik: koordinat `GestureStateMachine`, preview `<video>`, dan overlay kerangka landmark 21 titik.
2. **Peredam Jitter**:
   - Kombinasi **One-Euro Filter + Exponential Moving Average (EMA)** pada koordinat 2D agar goresan lambat stabil tanpa mengorbankan kecepatan gerak lintas layar.
3. **Kalibrasi & Hysteresis**:
   - Jarak pinch dinormalisasi terhadap skala telapak tangan (`WRIST #0` ke `MIDDLE_MCP #9`) agar tahan terhadap perubahan jarak tangan ke kamera.
   - Menggunakan dua ambang terpisah (`pinchEnterRatio` < `pinchExitRatio`) + *frame debounce* agar status cubitan tidak flicker.

### FR-02 — State Machine Gesture & Strict Pinch Gate
State wajib: `IDLE` | `HOVER_UI` | `PINCH_UI` | `DRAW_ACTIVE` | `PAN_ZOOM`.
1. **Pinch di Luar Canvas (`PINCH_UI`)**:
   - Memicu aksi klik UI pada tombol, swatch warna, layer item, atau *scrubbing* horizontal pada `<input type="range">`.
2. **Pinch di Dalam Canvas (`DRAW_ACTIVE`)**:
   - Memulai interaksi tool aktif pada artboard (menggambar stroke, shape, seleksi, fill, eyedropper).
3. **Larangan Bocor Lintas Batas (Outside-Origin Lock)**:
   - Jika user memulai pinch di luar bounding box canvas lalu menggeser tangan yang masih mencubit masuk ke dalam canvas, aplikasi **DILARANG** mulai menggambar (`blockedOutsidePinchEntry = true`) hingga cubitan dilepas penuh dan di-pinch ulang di dalam canvas.
4. **Spatial Pan & Zoom (`PAN_ZOOM`)**:
   - Satu tangan: cubit jari tengah (`#12`) + jempol (`#4`) saat telunjuk (`#8`) terbuka untuk menggeser (pan) canvas.
   - Dua tangan: cubit kedua tangan bersamaan untuk pan & pinch-zoom.
   - `PAN_ZOOM` hanya dievaluasi saat tidak sedang dalam `DRAW_ACTIVE` atau `PINCH_UI`.

### FR-03 — Non-Destructive Sandbox Test Mode
1. **Isolasi Kanvas Asli**:
   - **Test Mode** berfungsi murni sebagai ruang uji (*sandbox*) untuk mengetes tracking pointer, UI pinch-click, kalibrasi, dan respons pinch-to-draw **tanpa mengotori atau menyimpan coretan ke dokumen/kanvas utama**.
2. **Perilaku Coretan di Test Mode**:
   - Saat Test Mode aktif, goresan/shape yang digambar di atas kanvas dirender sebagai **Ephemeral Test Ink** (tinta uji sementara yang memudar otomatis dalam ~2.2 detik dan langsung dibersihkan saat keluar dari Test Mode).
   - Snapshot dokumen asli (`DocumentState` beserta seluruh stack Undo/Redo) dibekukan saat masuk ke Test Mode dan dipulihkan utuh saat keluar dari Test Mode, sehingga aksi uji klik UI sekalipun (misal klik *Clear* atau *Delete Layer*) tidak merusak karya pengguna.
   - Export (`PNG`, `SVG`, `JSON`) selalu mengecualikan tinta uji Test Mode.

### FR-04 — Fitur Studio Ilustrasi Hybrid
1. **Tools Inti**:
   - `Select/Move (V)`, `Vector Pen (P)`, `Pressure Brush (B)`, `Layer Eraser (E)`, `Line (L)`, `Rectangle (R)`, `Ellipse (O)`, `Fill/Bucket (G)`, `Eyedropper (I)`, `Pan Hand (H)`.
2. **Properti Brush & Shape**:
   - Size (`1–96px`), Opacity (`5–100%`), Stabilizer (`0–95%`), Velocity Dynamics toggle, Shape Fill toggle, Color Swatches + Hex input + Paper Tone.
3. **Manajemen Layer**:
   - Tambah, hapus (minimal 1 layer), toggle visibility, toggle lock, reorder naik/turun, layer opacity, clear active layer.
   - `Layer Eraser` hanya menghapus piksel pada layer aktif (via offscreen layer compositing) tanpa menembus kertas atau layer di bawahnya.
4. **Workspace & I/O**:
   - Zoom in/out/reset/fit, pan, editorial grid & snap-to-grid toggle, Undo/Redo, Export `PNG`, `SVG`, `JSON`, dan Import `JSON`.

---

## 3. Kebutuhan Non-Fungsional
- **Zero Dead UI**: Setiap tombol dan slider memiliki state dan handler nyata.
- **Strict TypeScript**: Bebas `any` liar, lulus `tsc --noEmit` dengan `strict: true` dan `noUncheckedIndexedAccess: true`.
- **Editorial Studio UI**: Desain gelap bersih (`#0c0d0f` / `#131519`), garis pemisah tipis (`hairline`), indikator batas zona canvas yang jelas, tanpa dekorasi kotak berlapis yang berlebihan.
