# PRD — Streaming Movies, TV Series & Live Football Web App

## 1. Project Overview

Buat aplikasi streaming berbasis **React.js** dengan desain modern, profesional, responsif, dan berorientasi pada pengalaman pengguna seperti platform streaming premium.

Aplikasi memiliki tiga fitur utama:
1. Movie Streaming — menelusuri, mencari, melihat detail, dan memutar film.
2. TV Series Streaming — menelusuri serial, memilih season dan episode, serta memutar video dengan subtitle.
3. Live Football — melihat pertandingan sepak bola yang sedang berlangsung, jadwal pertandingan, liga, dan menonton pertandingan apabila tersedia sumber streaming yang dapat diputar.

### Teknologi
- React.js dengan Vite.
- Tailwind CSS.
- React Router untuk navigasi.
- Lucide React untuk ikon.
- Native HTML5 Video untuk sumber video yang kompatibel.
- HLS.js jika sumber streaming menggunakan HLS `.m3u8`.
- Axios atau Fetch API untuk komunikasi backend.

## 2. Backend API Configuration

Gunakan backend lokal sebagai sumber data utama selama pengembangan.

```env
VITE_API_BASE_URL=http://localhost:8000
```

Semua permintaan API harus melalui konfigurasi base URL tersebut. Jangan menulis alamat backend secara berulang di setiap komponen.

Buat satu lapisan API service, misalnya:
- `src/services/api.js`
- `src/services/movieService.js`
- `src/services/seriesService.js`
- `src/services/footballService.js`

Tangani loading, error, timeout, data kosong, dan respons API yang tidak valid.

Jangan mengasumsikan struktur JSON respons sebelum memeriksa hasil endpoint. Sesuaikan normalisasi data dengan respons backend yang sebenarnya.

## 3. API Endpoint Inventory

### A. Movie

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/movies?page=1` | Katalog film dengan pagination |
| GET | `/search?q=Avatar` | Pencarian film dan serial |
| GET | `/search/suggest?q=Avatar` | Autocomplete pencarian |
| GET | `/detail/8906247916759695608` | Detail film, sinopsis, dan informasi audio |
| GET | `/api/stream/8906247916759695608` | Mendapatkan opsi streaming film |
| GET | `/api/stream/8906247916759695608/captions` | Mendapatkan track subtitle |
| GET | `/home` | Banner, bagian rekomendasi, dan feed beranda |

ID film di atas hanya contoh. Gunakan ID dinamis dari data API.

### B. TV Series

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/tv-series?page=1` | Katalog serial |
| GET | `/episodes/6207982430134357800` | Daftar season dan jumlah episode |
| GET | `/api/stream/6207982430134357800?se=1&ep=1` | Sumber streaming episode |
| GET | `/api/stream/6207982430134357800/captions?se=1&ep=1` | Subtitle episode |

Parameter `se` dan `ep` harus dinamis berdasarkan season dan episode yang dipilih.

Contoh episode berikutnya:

`/api/stream/6207982430134357800?se=1&ep=2`

Jangan hardcode ID serial, season, atau episode ke komponen pemutar.

### C. Live Football

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/football/live` | Pertandingan yang sedang berlangsung |
| GET | `/football/upcoming` | Pertandingan mendatang |
| GET | `/football/direct` | Pertandingan dengan direct stream yang tersedia |
| GET | `/football/matches?date=01012026` | Pertandingan pada tanggal tertentu |
| GET | `/football/leagues` | Daftar liga dan jumlah pertandingan |

Format tanggal untuk parameter `date` adalah `DDMMYYYY`, sesuai dokumentasi endpoint.

Semua URL relatif di atas menggunakan base URL `http://localhost:8000`.

## 4. Application Pages

### A. Home Page

Buat halaman beranda dengan:
- Hero banner film atau serial unggulan.
- Kolom pencarian.
- Bagian Trending Movies.
- Bagian Popular TV Series.
- Bagian Continue Watching jika tersedia data progres lokal.
- Bagian Live Football yang menampilkan pertandingan live.
- Bagian Upcoming Matches.
- Skeleton loading saat mengambil data.
- Pesan error dan tombol retry.
- Empty state saat data tidak tersedia.

Data harus berasal dari API. Jangan mengarang judul, jadwal pertandingan, skor, atau tautan video untuk mengisi data kosong.

### B. Movie Catalog

Fitur:
- Grid poster film yang responsif.
- Pagination mengikuti parameter API.
- Navigasi ke detail film.
- Loading skeleton dan error handling.
- Search dan navigasi kembali tanpa kehilangan konteks yang diperlukan.

### C. Search Page

Fitur:
- Pencarian dengan debounce sekitar 300–500 ms.
- Autocomplete menggunakan `/search/suggest`.
- Hasil pencarian dari `/search`.
- Hasil film dan serial jika memang disediakan oleh backend.
- Indikator loading dan empty state.
- Batalkan request pencarian lama ketika kata kunci berubah.
- Jangan mengirim request berulang untuk setiap render.

### D. Movie Detail Page

Tampilkan:
- Poster dan backdrop jika tersedia.
- Judul, tahun, genre, durasi, rating, dan sinopsis sesuai data API.
- Informasi audio atau dubbing jika tersedia.
- Tombol Play Movie.
- Pemilihan kualitas 1080p, 720p, atau 480p jika opsi tersebut benar-benar tersedia dari respons stream.
- Subtitle selector jika track subtitle tersedia.

Ketika tombol Play ditekan, ambil sumber streaming dari endpoint film yang sesuai, lalu buka halaman pemutar.

### E. TV Series Detail Page

Tampilkan:
- Poster, sinopsis, dan informasi serial.
- Daftar season.
- Daftar episode untuk season yang dipilih.
- Judul episode jika tersedia.
- Tombol Play untuk setiap episode.
- Penanda episode yang sedang diputar.
- Tombol episode sebelumnya dan berikutnya.

Gunakan endpoint episode dan stream sesuai serial serta season/episode yang dipilih pengguna.

### F. Video Player Page

Buat pemutar video yang profesional dengan:
- Play/pause.
- Seek bar.
- Volume.
- Pengaturan kualitas jika sumber mendukung.
- Subtitle selector.
- Playback speed.
- Picture-in-picture jika didukung browser.
- Fullscreen.
- Indikator buffering.
- Error state dan tombol mencoba kembali.
- Tombol episode sebelumnya/berikutnya untuk serial.
- Layout portrait dan landscape yang responsif.

Gunakan HTML5 Video untuk sumber yang kompatibel. Gunakan HLS.js jika diperlukan untuk sumber HLS dan browser tidak mendukung HLS secara native.

Jangan menganggap semua URL streaming langsung kompatibel dengan HTML5 Video. Periksa format sumber, dukungan browser, CORS, dan kebutuhan autentikasi.

Untuk subtitle, dukung WebVTT secara native. Jika API memberikan subtitle SRT, konversi ke WebVTT di sisi aplikasi hanya jika format, encoding, dan izin akses memungkinkan. Jangan mengasumsikan endpoint captions selalu mengembalikan URL atau format tertentu; periksa respons aslinya.

### G. Live Football Page

Halaman live football harus memiliki tab:
- Live Now
- Upcoming
- Direct Streams
- Matches by Date
- Leagues

**Live Now**
- Ambil data dari `/football/live`.
- Tampilkan pertandingan yang sedang berlangsung sesuai status yang diberikan API.
- Tampilkan nama tim, logo, skor, waktu pertandingan, liga, dan status jika tersedia.
- Jangan membuat skor atau status palsu.

**Upcoming**
- Ambil data dari `/football/upcoming`.
- Tampilkan jadwal pertandingan.
- Sediakan informasi tanggal dan waktu berdasarkan respons API.

**Direct Streams**
- Ambil data dari `/football/direct`.
- Tampilkan hanya pertandingan yang benar-benar memiliki sumber stream berdasarkan data API.
- Sediakan tombol Watch Live jika sumber dapat digunakan.
- Bedakan antara direct video stream dan URL halaman pihak ketiga.

**Matches by Date**
- Sediakan date picker.
- Konversi tanggal pilihan ke format `DDMMYYYY`.
- Request endpoint `/football/matches?date=...`.
- Sediakan loading, error, dan empty state.

**Leagues**
- Ambil data dari `/football/leagues`.
- Tampilkan daftar liga dengan jumlah pertandingan jika tersedia.
- Jika API tidak menyediakan filter liga, jangan menganggap filter tersebut sudah didukung backend.

### H. Live Match Player

Ketika pengguna memilih pertandingan:
1. Periksa data pertandingan dan sumber streaming yang tersedia.
2. Jika ada sumber video yang didukung, tampilkan pemutar.
3. Jika hanya ada URL halaman pertandingan, tampilkan informasi pertandingan dan opsi membuka halaman tersebut.
4. Jika tidak ada stream, tampilkan pesan bahwa sumber video belum tersedia.
5. Jangan membuat URL stream sendiri dengan menebak pola endpoint.
6. Jangan mencoba melewati DRM, autentikasi, atau pembatasan akses penyiar.

Pemutaran hanya boleh menggunakan sumber yang memang diizinkan untuk diakses dan ditayangkan.

## 5. Responsive Design and Bottom Navigation

Prioritaskan desain mobile-first dengan dukungan desktop, tablet, dan smartphone.

### Mobile Bottom Navigation

Buat bottom navigation bar yang tetap terlihat pada layar mobile, dengan lima menu:
1. Home
2. Movies
3. Series
4. Football
5. Search

Ketentuan:
- Ikon dan label untuk setiap menu.
- Penanda halaman aktif.
- Navigasi bekerja menggunakan React Router.
- Area sentuh nyaman, minimal sekitar 44 × 44 px.
- Gunakan safe-area inset untuk perangkat dengan gesture navigation.
- Konten utama harus memiliki padding bawah agar tidak tertutup bottom bar.
- Bottom bar tidak boleh menutupi kontrol video atau subtitle.
- Pada halaman player fullscreen, sembunyikan atau sesuaikan bottom bar agar tidak mengganggu pemutaran.
- Pada desktop, gunakan navigasi atas atau sidebar yang konsisten dan bottom bar dapat disembunyikan.

## 6. UI/UX Direction

Gunakan gaya visual premium terinspirasi platform streaming modern, tanpa menyalin merek atau aset berhak cipta.

Arah desain:
- Dark theme dengan latar charcoal atau navy gelap.
- Aksen warna merah atau warna kontras untuk tombol Play dan Live.
- Poster dengan aspect ratio yang konsisten.
- Rounded cards dan shadow halus.
- Animasi hover dan transisi ringan.
- Tipografi jelas dan hierarki visual yang rapi.
- Layout yang terasa seperti aplikasi mobile saat dibuka melalui smartphone.
- Tampilan desktop memanfaatkan lebar layar secara optimal.
- Status LIVE harus mudah dikenali, tetapi hanya ditampilkan jika status API mendukungnya.

Hindari animasi berat dan efek 3D berlebihan yang dapat menurunkan performa pada perangkat berspesifikasi rendah.

## 7. Performance and API Efficiency

- Jangan melakukan request API berulang pada setiap render.
- Gunakan React Query atau mekanisme caching yang sesuai.
- Gunakan stale time yang masuk akal untuk setiap jenis data.
- Data katalog dan detail dapat di-cache lebih lama daripada status pertandingan live.
- Jangan melakukan polling agresif terhadap endpoint live.
- Jika diperlukan, gunakan interval refresh yang wajar dan hentikan polling ketika halaman tidak aktif.
- Gunakan lazy loading untuk gambar poster.
- Terapkan debounce pada pencarian.
- Batalkan request yang sudah tidak relevan.
- Jangan melakukan preload video besar tanpa kebutuhan yang jelas.
- Hindari request semua endpoint sekaligus ketika halaman tidak membutuhkannya.

## 8. Error Handling

Setiap halaman harus menangani:
- Backend tidak dapat dihubungi.
- Timeout.
- HTTP 4xx dan 5xx.
- JSON tidak valid.
- Properti respons yang tidak tersedia.
- Daftar kosong.
- Poster gagal dimuat.
- Stream tidak kompatibel.
- Subtitle gagal dimuat.
- Browser tidak mendukung format video.
- CORS atau pembatasan sumber video.

Tampilkan pesan yang mudah dipahami dan tombol retry bila relevan. Jangan menampilkan raw stack trace kepada pengguna.

## 9. Recommended Project Structure

```text
src/
├── components/
│   ├── layout/
│   │   ├── AppLayout.jsx
│   │   ├── Navbar.jsx
│   │   └── BottomNavigation.jsx
│   ├── movie/
│   │   ├── MovieCard.jsx
│   │   └── MovieGrid.jsx
│   ├── series/
│   │   ├── SeasonSelector.jsx
│   │   └── EpisodeList.jsx
│   ├── football/
│   │   ├── MatchCard.jsx
│   │   ├── LiveBadge.jsx
│   │   └── LeagueList.jsx
│   ├── player/
│   │   ├── VideoPlayer.jsx
│   │   └── PlayerControls.jsx
│   └── common/
│       ├── Skeleton.jsx
│       ├── ErrorState.jsx
│       └── EmptyState.jsx
├── pages/
│   ├── HomePage.jsx
│   ├── MoviesPage.jsx
│   ├── SeriesPage.jsx
│   ├── SearchPage.jsx
│   ├── MovieDetailPage.jsx
│   ├── SeriesDetailPage.jsx
│   ├── PlayerPage.jsx
│   └── FootballPage.jsx
├── services/
│   ├── api.js
│   ├── movieService.js
│   ├── seriesService.js
│   └── footballService.js
├── hooks/
├── utils/
├── App.jsx
└── main.jsx
```

Sesuaikan struktur ini jika proyek yang sudah ada menggunakan konvensi berbeda.

## 10. Acceptance Criteria

Proyek dinyatakan selesai apabila:

- Semua halaman utama dapat dibuka dan navigasi berjalan.
- Base URL backend dapat dikonfigurasi melalui `.env`.
- Endpoint film, serial, dan football terhubung sesuai kebutuhan halaman.
- ID, season, episode, dan tanggal bersifat dinamis.
- UI dapat menangani loading, error, dan data kosong.
- Bottom navigation berfungsi di smartphone dan tidak menutupi konten.
- Layout responsif pada mobile, tablet, dan desktop.
- Pemutar video dapat memutar sumber yang kompatibel.
- Subtitle tersedia jika respons API mendukungnya.
- Live football menampilkan informasi sesuai respons API.
- Aplikasi tidak mengarang URL stream atau data pertandingan.
- Tidak ada request API yang tidak diperlukan.
- Tidak ada error console yang kritis.
- Proyek dapat dijalankan menggunakan `npm run dev`.

## 11. Instructions for the AI Coding Agent

Sebelum mulai membuat UI, uji endpoint backend lokal yang tersedia dan dokumentasikan bentuk respons JSON setiap endpoint.

Jangan mengubah backend atau kontrak API tanpa kebutuhan yang jelas. Jika endpoint mengembalikan bentuk data berbeda dari perkiraan, sesuaikan frontend melalui normalisasi data di service layer.

Implementasikan aplikasi secara bertahap:
1. Setup React, Vite, Tailwind CSS, dan routing.
2. Buat API service dan validasi respons endpoint.
3. Buat layout global serta bottom navigation.
4. Implementasikan Home, Movies, Series, dan Search.
5. Implementasikan halaman detail dan video player.
6. Implementasikan Live Football.
7. Tambahkan loading, error handling, dan caching.
8. Uji responsivitas, navigasi, dan seluruh alur pengguna.

Gunakan data asli dari backend ketika tersedia. Data mock hanya boleh digunakan untuk pengembangan sementara dan harus dipisahkan secara jelas dari integrasi API sebenarnya.

Hasil akhir harus berupa proyek React.js yang siap dikembangkan lebih lanjut, dengan kode modular, mudah dipelihara, dan responsif.
