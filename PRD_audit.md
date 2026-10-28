# FULL PROJECT BUG AUDIT & AUTOMATIC BUG FIX — FRONTEND, BACKEND, API, VIDEO PLAYER, DAN DEPLOYMENT

## 1. TUJUAN UTAMA

Lakukan audit teknis menyeluruh terhadap seluruh project website ini, meliputi semua halaman frontend, komponen UI, routing, state management, integrasi API, backend, endpoint, pemrosesan video, proxy streaming, cache, database jika digunakan, keamanan, performa, serta konfigurasi deployment.

Tugas kamu bukan hanya menemukan bug. Kamu harus **mengidentifikasi penyebabnya, memperbaiki kode yang bermasalah, dan memverifikasi hasil perbaikannya**.

Saya ingin website berjalan stabil, responsif, aman, efisien, dan siap digunakan pada desktop maupun perangkat Android.

### Aturan utama

1. Audit seluruh project berdasarkan kode yang benar-benar ada di repository.
2. Periksa dokumentasi, `README`, `PRD`, konfigurasi, struktur direktori, serta file contoh yang relevan sebelum mengubah kode.
3. Identifikasi seluruh halaman, route, komponen, endpoint, dan alur data yang digunakan.
4. Perbaiki bug secara langsung, bukan sekadar memberikan saran.
5. Pertahankan desain, fitur, fungsi bisnis, kontrak API, dan perilaku yang sudah benar.
6. Jangan melakukan redesign besar-besaran atau mengganti arsitektur tanpa kebutuhan teknis yang jelas.
7. Jangan menghapus fitur hanya karena fitur tersebut sulit diperbaiki.
8. Jangan membuat endpoint, response, data film, sumber streaming, atau konfigurasi palsu untuk membuat pengujian terlihat berhasil.
9. Jangan mengubah atau menghapus file `.env` yang berisi konfigurasi asli tanpa alasan yang kuat. Jangan pernah mencetak secret atau API key ke laporan.
10. Jangan berhenti setelah menemukan beberapa bug pertama. Lanjutkan audit seluruh area yang relevan sampai semua area telah diperiksa atau hambatannya didokumentasikan.

## 2. TAHAP PERTAMA — PEMETAAN SELURUH PROJECT

Sebelum melakukan perubahan, pelajari struktur project dan buat inventaris komponen yang akan diaudit.

### Frontend

Identifikasi seluruh:
- Halaman home.
- Halaman pencarian.
- Halaman kategori, trending, atau daftar film.
- Halaman detail film dan serial.
- Halaman pemutaran video dan episode.
- Halaman rekomendasi.
- Navbar, footer, sidebar, dan navigasi mobile.
- Modal, dropdown, carousel, tab, form, dan komponen interaktif.
- Loading state, empty state, error state, dan halaman fallback.
- Routing, lazy loading, dan dynamic import.
- Pengelolaan state, cache frontend, dan penyimpanan lokal.
- Komponen yang menggunakan API eksternal atau backend sendiri.

Sesuaikan daftar tersebut dengan halaman yang benar-benar ditemukan. Jangan menganggap halaman yang tidak ada sebagai fitur yang harus dibuat.

### Backend

Identifikasi:
- Seluruh endpoint dan HTTP method.
- Route handler, controller, service, middleware, dan utilitas.
- Validasi request dan response.
- Integrasi provider atau API eksternal.
- Resolver sumber video dan episode.
- Proxy streaming, jika tersedia.
- Sistem cache, TTL, invalidasi, dan refresh.
- Database, ORM, dan migrasi jika digunakan.
- Rate limiter, retry, timeout, serta penanganan error.
- Authentication dan authorization jika tersedia.
- Konfigurasi environment dan platform deployment.
- Background jobs, scheduled tasks, dan mekanisme refresh data.

### Hasil tahap pertama

Buat peta hubungan antara halaman, komponen, endpoint, service, provider, dan database. Gunakan peta tersebut untuk memastikan tidak ada alur penting yang terlewat.

## 3. AUDIT BUG SELURUH HALAMAN FRONTEND

Periksa setiap halaman dan komponen secara sistematis.

### A. Routing dan navigasi

Cari dan perbaiki:
- Halaman yang menghasilkan 404 padahal route seharusnya tersedia.
- Link yang salah atau mengarah ke halaman yang tidak sesuai.
- Navigasi kembali yang merusak state.
- Parameter route atau query string yang tidak terbaca.
- Halaman detail atau episode yang salah berdasarkan ID.
- Redirect yang berulang.
- Dynamic import atau lazy-loaded module yang gagal dimuat.
- Konflik route dan kesalahan penanganan URL langsung.
- Halaman yang hanya berfungsi jika dibuka dari home tetapi gagal saat di-refresh.

Pastikan deep link dan refresh halaman bekerja sesuai arsitektur deployment.

### B. Pengambilan data dan integrasi API

Periksa:
- Request yang menggunakan URL atau endpoint salah.
- Parameter wajib yang hilang.
- Ketidaksesuaian format response dengan frontend.
- Kesalahan parsing JSON.
- Request yang tidak menangani status HTTP non-2xx.
- Komponen yang tidak berhenti loading saat request gagal.
- Race condition saat pengguna berpindah halaman dengan cepat.
- Request duplikat yang tidak diperlukan.
- Data lama yang menimpa hasil request terbaru.
- Penanganan response kosong atau tidak lengkap.
- Penggunaan data mock atau fallback yang tidak sengaja muncul di production.

Pastikan error API tidak menyebabkan seluruh halaman crash jika kegagalan dapat ditangani secara lokal.

### C. State management dan lifecycle

Audit:
- State yang tidak pernah diperbarui.
- Stale state dan closure yang salah.
- `useEffect` atau mekanisme lifecycle yang menyebabkan request berulang.
- Event listener yang tidak dibersihkan.
- Timer atau subscription yang berjalan setelah komponen dilepas.
- Race condition saat beberapa request berjalan bersamaan.
- Penggunaan `localStorage` atau `sessionStorage` yang tidak aman ketika API browser tidak tersedia.
- State loading, error, dan success yang saling bertentangan.

Jangan menambahkan state management baru jika mekanisme yang ada sudah memadai.

### D. UI, layout, dan responsive design

Periksa seluruh halaman pada:
- Android dengan layar kecil.
- Tablet.
- Desktop.
- Viewport sempit dan lebar.
- Mode fullscreen jika berkaitan dengan player.

Perbaiki:
- Elemen yang saling menutupi.
- Tombol yang tidak dapat ditekan.
- Overflow horizontal.
- Ukuran poster dan gambar yang tidak konsisten.
- Teks terpotong atau melampaui container.
- Navbar atau bottom navigation yang menghalangi konten.
- Modal dan dropdown yang keluar dari layar.
- Z-index dan stacking context yang bermasalah.
- Area sentuh yang terlalu kecil.
- Kontras warna atau fokus keyboard yang tidak memadai.
- Layout yang rusak saat loading atau data kosong.

Pertahankan identitas visual website. Jangan mengubah seluruh desain untuk menyelesaikan bug yang hanya membutuhkan perbaikan lokal.

### E. Gambar dan aset

Audit:
- Thumbnail yang gagal dimuat.
- URL gambar yang tidak valid.
- Fallback gambar yang tidak bekerja.
- Layout shift saat gambar dimuat.
- Penggunaan lazy loading yang tepat.
- Cache browser dan kebijakan cache yang tidak sesuai.
- Gambar yang dimuat berulang tanpa kebutuhan.
- Penggunaan aset eksternal yang tidak tersedia atau diblokir.

Jangan membuat URL gambar palsu. Gunakan data dan mekanisme gambar yang sudah tersedia.

### F. Form, tombol, dan interaksi

Pastikan setiap kontrol memiliki perilaku yang benar.

Periksa:
- Tombol tanpa aksi.
- Form yang tidak divalidasi.
- Event handler yang dijalankan dua kali.
- Klik yang merambat ke elemen induk secara tidak sengaja.
- Keyboard interaction dan fokus.
- State disabled yang tidak sesuai.
- Toast atau notifikasi yang tidak pernah hilang.
- Modal yang tidak dapat ditutup.
- Aksi yang dijalankan sebelum data tersedia.

Jangan mengubah tombol menjadi dekorasi atau menghilangkan aksi yang sudah ada.

## 4. AUDIT KHUSUS VIDEO PLAYER DAN STREAMING

Karena website memiliki fitur pemutaran video, area ini harus diperiksa secara mendalam.

### A. Interaksi player

Periksa:
- Tap pada bagian tengah video di Android.
- Play/Pause.
- Seek bar dan pengaturan waktu.
- Fullscreen masuk dan keluar.
- Kontrol saat orientasi layar berubah.
- Event mouse, pointer, dan touch.
- Konflik overlay, z-index, dan `pointer-events`.
- Kontrol yang tidak responsif di mobile.
- Pengelolaan kontrol ketika video sedang buffering.

Jangan menganggap masalah selesai hanya karena player terlihat normal pada desktop.

### B. Pemutaran video

Periksa:
- URL sumber video yang kosong atau kedaluwarsa.
- Format video yang tidak didukung.
- Kegagalan pemuatan metadata.
- HTTP error pada sumber video.
- Masalah CORS jika relevan.
- Respons `Content-Type`, `Content-Length`, dan dukungan byte range pada proxy.
- Permintaan `Range` dan respons `206 Partial Content` jika diperlukan oleh implementasi streaming.
- Penanganan request `HEAD` jika memang dibutuhkan.
- Timeout dan koneksi upstream yang terputus.
- Buffering yang tidak pernah selesai.
- Pergantian episode yang gagal.
- Posisi pemutaran yang hilang ketika berpindah sumber.
- Kualitas video dan track subtitle yang tidak sesuai.

Jangan mengubah header streaming secara sembarangan. Cocokkan perilaku proxy dengan kebutuhan player dan karakteristik sumber sebenarnya.

### C. Fallback sumber video

Audit apakah mekanisme pergantian sumber otomatis benar-benar tersedia.

Jika sumber utama gagal:
1. Deteksi kegagalan yang relevan.
2. Periksa sumber alternatif valid yang benar-benar tersedia.
3. Pastikan format sumber kompatibel.
4. Coba sumber berikutnya dengan timeout dan batas percobaan.
5. Hindari retry tanpa batas dan pergantian sumber berulang.
6. Jangan menampilkan pesan error teknis selama fallback berlangsung.
7. Jika semua sumber yang layak dicoba gagal, tampilkan pesan yang ramah.

Jangan mengklaim sumber alternatif tersedia jika backend tidak mengembalikannya.

### D. Subtitle dan episode

Periksa:
- Pemilihan subtitle Bahasa Indonesia secara otomatis jika tersedia.
- Penggunaan metadata bahasa subtitle yang benar.
- Sinkronisasi subtitle.
- Posisi subtitle pada layar kecil dan fullscreen.
- Pergantian episode berikutnya.
- Preload episode berikutnya hanya jika didukung dan tidak menyebabkan request berlebihan.
- Pencegahan pergantian episode ganda ketika event `ended` dipicu lebih dari sekali.

Pertahankan kontrol manual subtitle dan kualitas.

## 5. AUDIT BACKEND DAN SEMUA ENDPOINT

Lakukan inventaris seluruh endpoint yang benar-benar terdaftar, kemudian uji masing-masing endpoint sesuai fungsi dan kebutuhan autentikasinya.

### A. Route dan validasi

Periksa:
- Endpoint yang tidak terdaftar atau salah path.
- HTTP method yang tidak sesuai.
- Parameter path dan query yang tidak divalidasi.
- Input kosong atau tipe data salah.
- Response schema yang tidak konsisten.
- Status code yang tidak sesuai.
- Endpoint yang gagal saat data tidak ditemukan.
- Error handling yang membocorkan detail internal.
- Request body terlalu besar jika relevan.

Gunakan validasi sesuai framework yang sudah dipakai.

### B. Provider dan API eksternal

Periksa:
- Endpoint upstream yang salah.
- Perubahan struktur response upstream.
- Provider yang tidak tersedia.
- Timeout dan koneksi terputus.
- Respons HTML atau error page yang diproses sebagai JSON.
- URL upstream yang tidak tervalidasi.
- Retry yang terlalu agresif.
- Request eksternal yang dilakukan berulang untuk data sama.
- Error yang tidak diterjemahkan menjadi response backend yang stabil.

Pertahankan kontrak API yang digunakan frontend.

### C. Cache dan rate limit

Audit:
- Apakah cache benar-benar digunakan pada jalur request yang tepat.
- Cache key yang bertabrakan antarprovider atau parameter.
- TTL yang tidak sesuai.
- Cache yang tidak pernah kedaluwarsa atau terlalu cepat hilang.
- Cache stampede ketika banyak request datang bersamaan.
- Request upstream duplikat untuk data yang sama.
- Invalidation yang menghapus terlalu banyak data.
- Refresh job yang berjalan berulang atau tidak berhenti.
- Perilaku cache saat deployment menggunakan serverless atau banyak instance.

Jika upstream memiliki batas request, optimalkan pemakaian cache dan request deduplikasi.

Jangan menganggap cache in-memory selalu bertahan setelah function serverless berhenti. Sesuaikan solusi dengan penyimpanan yang benar-benar tersedia pada project.

### D. Timeout, retry, dan concurrency

Periksa:
- Request yang menggantung tanpa batas waktu.
- Retry pada error yang seharusnya tidak diulang.
- Retry berlebihan yang memperburuk rate limit.
- Lock global yang menyebabkan request pengguna saling menunggu.
- Race condition dalam refresh cache.
- Kebocoran koneksi.
- Pool koneksi yang melebihi batas hosting.
- Operasi blocking yang menghambat request lain.

Gunakan timeout, concurrency, dan retry yang terukur. Jangan melakukan retry otomatis terhadap semua status HTTP.

### E. Database dan ORM jika digunakan

Periksa:
- Koneksi database gagal.
- Environment database salah.
- Migrasi yang tidak sinkron.
- Query lambat atau berulang.
- N+1 query.
- Index yang diperlukan tetapi tidak tersedia.
- Pool koneksi yang tidak sesuai lingkungan deployment.
- Transaksi yang tidak ditutup.
- Cache database yang tidak konsisten.
- Perbedaan konfigurasi development dan production.

Jangan menjalankan migrasi destruktif atau menghapus data produksi selama audit.

Jika project tidak menggunakan database, jangan menambahkan database baru hanya demi menyelesaikan audit.

### F. Proxy streaming dan keamanan SSRF

Jika backend menerima URL atau meneruskan request ke sumber eksternal, audit risiko server-side request forgery (SSRF).

- Batasi tujuan request sesuai provider atau domain yang memang diizinkan.
- Validasi skema URL.
- Hindari akses tidak sengaja ke localhost, jaringan privat, metadata cloud, atau alamat internal.
- Periksa redirect agar tidak melewati batas domain yang diizinkan.
- Jangan meneruskan header sensitif ke host yang tidak dipercaya.
- Hindari open proxy yang dapat digunakan untuk mengambil URL sembarang.
- Pertahankan dukungan sumber video yang sah dan diperlukan.

Jangan mematikan validasi keamanan hanya agar satu sumber streaming dapat diputar.

## 6. AUDIT KEAMANAN

Lakukan pemeriksaan keamanan yang relevan terhadap stack project.

Periksa:
- Secret atau API key yang tertanam dalam source code.
- Secret yang terekspos ke frontend.
- Environment variable yang hilang atau salah nama.
- Input yang tidak tervalidasi.
- XSS dan penggunaan HTML mentah.
- SSRF pada proxy.
- CORS yang terlalu terbuka.
- Rate limit yang tidak efektif.
- Header keamanan yang relevan.
- Error response yang membocorkan stack trace.
- Log yang mencetak token, cookie, atau URL sensitif.
- Endpoint internal yang dapat diakses tanpa kontrol yang semestinya.
- Dependency yang memiliki kerentanan yang diketahui.
- Penyalahgunaan redirect atau parameter URL.
- Penyimpanan data sensitif yang tidak diperlukan.

Jangan menambahkan autentikasi baru atau mengubah model izin jika project memang dirancang tanpa autentikasi. Fokus pada risiko yang benar-benar relevan dengan arsitektur yang ada.

Jangan menjalankan eksploitasi destruktif, mengirim request ke sistem pihak ketiga tanpa izin, atau menggunakan data produksi untuk pengujian yang berisiko.

## 7. AUDIT PERFORMA DAN PENGGUNAAN RESOURCE

Identifikasi penyebab:
- Halaman lambat dimuat.
- Bundle JavaScript terlalu besar.
- Dynamic import gagal.
- Render berulang yang tidak diperlukan.
- Request API berlebihan.
- Gambar terlalu besar.
- Cache tidak efektif.
- Proses backend mengonsumsi CPU atau memori berlebihan.
- Buffering video akibat perilaku proxy yang salah.
- Query database yang lambat.
- Background job yang mengganggu request pengguna.

Terapkan optimasi hanya jika sesuai dan dapat diverifikasi.

Prioritaskan:
- Mengurangi request duplikat.
- Menggunakan cache dengan benar.
- Lazy loading untuk halaman atau komponen yang sesuai.
- Menghindari render ulang yang tidak perlu.
- Memperbaiki lifecycle dan kebocoran resource.
- Menggunakan connection pooling sesuai batas hosting.
- Mengurangi ukuran aset tanpa merusak kualitas.
- Mempertahankan kompatibilitas deployment.

Jangan menambahkan polling atau prefetch agresif demi membuat UI terasa cepat.

## 8. AUDIT ERROR LOG DAN PENANGANAN KEGAGALAN

Periksa log yang tersedia untuk menemukan:
- Error runtime.
- Unhandled promise rejection.
- Error import atau build.
- Endpoint yang mengembalikan 4xx/5xx.
- Timeout.
- Error provider.
- Error database.
- Error pemutaran video.
- Kegagalan deployment.
- Error konfigurasi environment.

Perbaiki penyebab utama, bukan hanya menyembunyikan pesan error.

Gunakan logging yang:
- Memberikan konteks yang cukup untuk debugging.
- Tidak mencetak secret, token, cookie, atau data sensitif.
- Membedakan error yang dapat dipulihkan dari error fatal.
- Tidak menghasilkan log berulang tanpa kendali.

Pada frontend, tampilkan pesan ramah kepada pengguna. Pada backend, simpan detail teknis yang diperlukan secara aman.

## 9. AUDIT KONFIGURASI DAN DEPLOYMENT

Sesuaikan pemeriksaan dengan platform yang benar-benar digunakan project.

Periksa:
- Build frontend.
- Build atau startup backend.
- Versi runtime Node.js, Python, atau runtime yang relevan.
- Environment variable wajib.
- Path file dan import yang hanya bekerja pada Windows.
- Perbedaan case-sensitive antara Windows dan Linux.
- File yang diperlukan tetapi tidak masuk repository.
- Dependency yang hilang.
- Konfigurasi routing dan rewrite.
- Konfigurasi serverless dan batas eksekusi.
- Penggunaan filesystem yang tidak persisten pada serverless.
- Scheduled task yang tidak didukung platform.
- Timeout dan ukuran payload deployment.
- Konfigurasi CORS dan URL backend frontend.

Jangan memindahkan project ke platform lain atau mengganti stack. Perbaiki konfigurasi yang diperlukan agar project dapat berjalan pada lingkungan target yang saat ini digunakan.

## 10. STRATEGI PERBAIKAN

Setelah audit awal, kelompokkan temuan berdasarkan prioritas.

### P0 — Kritis
Contoh:
- Kebocoran secret.
- Risiko keamanan serius.
- Backend tidak dapat dijalankan.
- Kerusakan data yang berisiko.
- Proxy terbuka yang berbahaya.

### P1 — Tinggi
Contoh:
- Halaman utama crash.
- Video tidak bisa diputar secara umum.
- Endpoint inti gagal.
- Cache menyebabkan request upstream berlebihan.
- Navigasi utama rusak.

### P2 — Sedang
Contoh:
- Fitur tertentu gagal pada Android.
- Error state tidak tepat.
- Rekomendasi atau subtitle tidak berfungsi.
- Tampilan rusak pada ukuran layar tertentu.

### P3 — Rendah
Contoh:
- Masalah kosmetik.
- Pesan UI kurang konsisten.
- Optimasi kecil tanpa dampak besar.

Urutan kerja:
1. Temukan dan dokumentasikan bug.
2. Identifikasi penyebab utama.
3. Perbaiki masalah kritis dan berisiko tinggi terlebih dahulu.
4. Lanjutkan ke seluruh bug lainnya.
5. Jalankan pengujian setelah setiap kelompok perubahan.
6. Lakukan regression test pada fitur yang terkait.
7. Periksa kembali diff agar tidak ada perubahan yang tidak relevan.

Jangan hanya memperbaiki P0/P1 lalu mengabaikan bug lainnya. Audit harus mencakup seluruh area project, dengan prioritas menentukan urutan perbaikan.

## 11. PENGUJIAN WAJIB

Gunakan test yang sudah tersedia dan tambahkan test terarah untuk bug penting yang ditemukan.

### Frontend
- [ ] Seluruh route utama dapat dibuka.
- [ ] Navigasi dan deep link berfungsi.
- [ ] Request API menangani loading, success, empty, dan error.
- [ ] Komponen tidak crash saat data kosong.
- [ ] Interaksi tombol dan modal berfungsi.
- [ ] Responsive layout diperiksa.
- [ ] Dynamic import dan lazy loading berfungsi.
- [ ] Player dan kontrol Android diuji jika lingkungan tersedia.

### Backend
- [ ] Semua endpoint terdaftar telah diinventarisasi.
- [ ] Endpoint penting diuji dengan input valid.
- [ ] Input tidak valid ditangani dengan benar.
- [ ] Data tidak ditemukan menghasilkan response yang sesuai.
- [ ] Timeout dan kegagalan upstream ditangani.
- [ ] Cache dan deduplikasi request diperiksa.
- [ ] Tidak ada retry tanpa batas.
- [ ] Tidak ada error kritis yang belum ditangani.
- [ ] Pemeriksaan keamanan relevan telah dilakukan.

### Build dan regresi
- [ ] Dependency dan import valid.
- [ ] Build frontend berhasil.
- [ ] Pemeriksaan tipe dan lint berjalan jika tersedia.
- [ ] Test backend berhasil.
- [ ] Test frontend berhasil jika tersedia.
- [ ] Konfigurasi deployment diverifikasi.
- [ ] Tidak ada perubahan kontrak API yang tidak disengaja.
- [ ] Tidak ada secret yang masuk ke source code atau laporan.

Jika tidak ada test otomatis, buat pengujian minimal yang sesuai dengan framework. Jangan memasang tool pengujian besar jika tidak diperlukan.

Jika pengujian memerlukan API key, database, perangkat Android, atau layanan eksternal yang tidak tersedia, tandai sebagai `BLOCKED` atau `NOT RUN`, jelaskan penyebabnya, dan tetap jalankan semua pengujian lokal yang memungkinkan.

## 12. KETENTUAN PENTING SAAT MENGUBAH KODE

- Jangan melakukan rewrite total.
- Jangan menghapus fitur yang masih digunakan.
- Jangan mengganti seluruh desain.
- Jangan mengganti API atau provider tanpa alasan yang terbukti.
- Jangan menghapus cache hanya untuk menghilangkan error.
- Jangan menonaktifkan validasi, keamanan, atau rate limit agar test lolos.
- Jangan mengubah data produksi.
- Jangan menambahkan mock data untuk menutupi bug.
- Jangan memperbaiki satu halaman dengan cara merusak halaman lainnya.
- Jangan mengubah format response endpoint tanpa memperbarui semua pemakai yang relevan dan menjaga kompatibilitas.
- Jangan mengklaim suatu bug telah diperbaiki jika belum menguji perilakunya.
- Jangan menghentikan audit setelah menemukan bug pertama.
- Hindari refactor besar ketika perbaikan lokal lebih aman.
- Catat perubahan yang berpotensi memengaruhi behavior.

Jika menemukan area yang tidak dapat diperbaiki dengan aman karena keterbatasan API, data, atau akses lingkungan, jelaskan masalah dan kebutuhan yang belum tersedia. Jangan berpura-pura bahwa masalah sudah selesai.

## 13. FORMAT LAPORAN AKHIR

Setelah seluruh pekerjaan selesai, buat laporan dengan struktur berikut.

### A. Ringkasan
- Total bug yang ditemukan.
- Total bug yang diperbaiki.
- Jumlah berdasarkan prioritas P0, P1, P2, dan P3.
- Status umum frontend, backend, dan deployment.

### B. Daftar bug

Untuk setiap bug, tulis:
- ID bug.
- Area atau halaman.
- File dan lokasi kode yang relevan.
- Gejala.
- Penyebab utama.
- Perbaikan yang dilakukan.
- Hasil pengujian.
- Status: `FIXED`, `PARTIALLY FIXED`, `BLOCKED`, atau `NOT FIXED`.

### C. Daftar file yang diubah

Jelaskan perubahan penting pada setiap file dan alasan perubahan tersebut.

### D. Hasil pengujian

Gunakan tabel:

| Pemeriksaan | Status | Bukti atau catatan |
|---|---|---|
| Build frontend | PASS/FAIL/BLOCKED/NOT RUN | Hasil aktual |
| Test frontend | PASS/FAIL/BLOCKED/NOT RUN | Hasil aktual |
| Build backend | PASS/FAIL/BLOCKED/NOT RUN | Hasil aktual |
| Test endpoint | PASS/FAIL/BLOCKED/NOT RUN | Hasil aktual |
| Cache dan upstream | PASS/FAIL/BLOCKED/NOT RUN | Hasil aktual |
| Keamanan | PASS/FAIL/BLOCKED/NOT RUN | Temuan dan batasan |
| Responsive Android | PASS/FAIL/BLOCKED/NOT RUN | Metode pengujian |
| Deployment | PASS/FAIL/BLOCKED/NOT RUN | Hasil aktual |

### E. Bug yang belum terselesaikan

Sebutkan:
- Masalah yang masih ada.
- Mengapa belum diperbaiki.
- Apakah masalah membutuhkan akses API, perangkat, database, atau perubahan eksternal.
- Langkah lanjutan yang benar-benar diperlukan.

### F. Kesimpulan

Jelaskan kondisi project setelah audit berdasarkan bukti yang tersedia. Jangan menyatakan website 100% bebas bug atau siap production jika pengujian belum mendukung kesimpulan tersebut.

## 14. KRITERIA SELESAI

Pekerjaan dianggap selesai apabila:

1. Semua halaman, route, endpoint, dan alur utama sudah diinventarisasi.
2. Seluruh area relevan telah diperiksa.
3. Bug yang dapat diperbaiki dengan aman telah diperbaiki langsung.
4. Perbaikan telah diuji sejauh lingkungan memungkinkan.
5. Regression test dilakukan terhadap fitur terkait.
6. Build dan pemeriksaan yang tersedia telah dijalankan.
7. Tidak ada perubahan besar yang tidak diperlukan.
8. Semua keterbatasan dan bug yang belum selesai didokumentasikan.
9. Laporan akhir sesuai dengan perubahan kode dan hasil test yang benar-benar dilakukan.

**Mulai dengan memetakan repository, kemudian lakukan audit bertahap dan perbaikan langsung. Jangan hanya membuat checklist atau laporan statis. Tujuan akhirnya adalah project yang lebih stabil, bukan sekadar daftar masalah.**