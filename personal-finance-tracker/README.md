# Finora — Personal Finance Tracker

Aplikasi pencatatan keuangan harian dengan HTML/CSS/Vanilla JS, Express, SQLite, JWT cookie, bcrypt, dan Chart.js.

## Fitur
- Register, login, logout; password di-hash menggunakan bcrypt.
- JWT disimpan dalam cookie `HttpOnly`, `SameSite=Strict` (bukan localStorage).
- Dashboard saldo keseluruhan, pemasukan dan pengeluaran per bulan.
- CRUD transaksi, filter bulan/kategori/jenis, dan pencarian.
- Grafik kategori pengeluaran dan arus kas enam bulan.
- Dark/light mode dan export CSV yang dapat dibuka di Excel.
- SQLite dibuat otomatis saat server pertama kali dijalankan.

## Struktur
```text
personal-finance-tracker/
├── backend/
│   ├── data/                 # dibuat otomatis, database SQLite
│   ├── db.js
│   └── server.js
├── public/
│   ├── css/style.css
│   ├── js/auth.js
│   ├── js/app.js
│   ├── login.html
│   └── index.html
├── .env.example
├── .gitignore
└── package.json
```

## Menjalankan
1. Install Node.js LTS.
2. Buka folder proyek di VS Code, lalu terminal:
   ```bash
   npm install
   ```
3. Buat file `.env` dengan menyalin `.env.example`. Pada Windows PowerShell:
   ```powershell
   Copy-Item .env.example .env
   ```
   Ubah `JWT_SECRET` menjadi string acak panjang (minimal 32 karakter). Untuk membuatnya:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
4. Jalankan:
   ```bash
   npm run dev
   ```
   atau `npm start`.
5. Buka `http://localhost:3000`, lalu buat akun melalui halaman daftar.

## Database
SQLite tersimpan di `backend/data/finance.sqlite` dan tabel `users` serta `transactions` dibuat otomatis oleh `backend/db.js`. Tidak perlu menjalankan SQL manual.

## Endpoint API
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/summary?month=YYYY-MM`
- `GET /api/transactions?month=YYYY-MM&type=income&category=Gaji&search=...`
- `POST /api/transactions`
- `PUT /api/transactions/:id`
- `DELETE /api/transactions/:id`
- `GET /api/analytics?month=YYYY-MM`
- `GET /api/export?month=YYYY-MM`

## Catatan keamanan & penggunaan
- Untuk produksi, gunakan HTTPS dan set `COOKIE_SECURE=true`.
- Jangan commit `.env` atau file database ke repositori publik.
- Gunakan password unik. Tambahkan backup database berkala.
- Contoh ini menggunakan satu proses Node.js dan SQLite lokal; cocok untuk pembelajaran/penggunaan pribadi skala kecil. Untuk deployment publik, tambahkan CSRF token, validasi lebih ketat, logging, backup, dan strategi migrasi database.
- CDN Chart.js, Lucide, dan Google Fonts membutuhkan koneksi internet.
