require('dotenv').config();
const express = require('express');
const path = require('path');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const db = require('./db');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('JWT_SECRET belum diatur atau terlalu pendek. Salin .env.example menjadi .env dan isi secret minimal 32 karakter.');
  process.exit(1);
}

app.use(helmet({ contentSecurityPolicy: false })); // CDN digunakan oleh frontend.
app.use(express.json({ limit: '30kb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '..', 'public')));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false });
const categories = {
  income: ['Gaji', 'Bonus', 'Freelance', 'Hadiah', 'Investasi', 'Lainnya'],
  expense: ['Makan & Minum', 'Transportasi', 'Tagihan', 'Hiburan', 'Belanja', 'Kesehatan', 'Pendidikan', 'Lainnya']
};
const cookieOptions = {
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  sameSite: 'strict',
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000
};

function makeToken(user) {
  return jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
}
function auth(req, res, next) {
  const token = req.cookies.finance_token;
  if (!token) return res.status(401).json({ message: 'Silakan login terlebih dahulu.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.clearCookie('finance_token', { ...cookieOptions, maxAge: 0 });
    return res.status(401).json({ message: 'Sesi berakhir. Silakan login kembali.' });
  }
}
function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + 'T00:00:00Z'));
}
function validateTransaction(body) {
  const { type, amount, category, transaction_date, description = '' } = body || {};
  const numericAmount = Number(amount);
  if (!['income', 'expense'].includes(type)) return 'Jenis transaksi tidak valid.';
  if (!Number.isSafeInteger(numericAmount) || numericAmount <= 0 || numericAmount > 999999999999) return 'Nominal harus berupa bilangan bulat positif.';
  if (typeof category !== 'string' || !category.trim() || category.length > 60) return 'Kategori wajib diisi (maksimal 60 karakter).';
  if (!validDate(transaction_date)) return 'Tanggal harus valid dengan format YYYY-MM-DD.';
  if (typeof description !== 'string' || description.length > 500) return 'Catatan maksimal 500 karakter.';
  return null;
}

app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80)
      return res.status(400).json({ message: 'Nama harus terdiri dari 2–80 karakter.' });
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 150)
      return res.status(400).json({ message: 'Alamat email tidak valid.' });
    if (typeof password !== 'string' || password.length < 8 || password.length > 72)
      return res.status(400).json({ message: 'Password harus terdiri dari 8–72 karakter.' });

    const passwordHash = await bcrypt.hash(password, 12);
    const result = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run(name.trim(), email.trim().toLowerCase(), passwordHash);
    const user = { id: result.lastInsertRowid, name: name.trim(), email: email.trim().toLowerCase() };
    res.cookie('finance_token', makeToken(user), cookieOptions);
    res.status(201).json({ user });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ message: 'Email sudah terdaftar.' });
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string')
      return res.status(400).json({ message: 'Email dan password wajib diisi.' });
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
    if (!user || !(await bcrypt.compare(password, user.password_hash)))
      return res.status(401).json({ message: 'Email atau password salah.' });
    res.cookie('finance_token', makeToken(user), cookieOptions);
    res.json({ user: { id: user.id, name: user.name, email: user.email } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('finance_token', { ...cookieOptions, maxAge: 0 });
  res.json({ message: 'Berhasil logout.' });
});

app.get('/api/auth/me', auth, (req, res) => {
  const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(401).json({ message: 'Akun tidak ditemukan.' });
  res.json({ user });
});

app.get('/api/summary', auth, (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : new Date().toISOString().slice(0, 7);
  const total = db.prepare(`SELECT
    COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE -amount END), 0) AS balance,
    COALESCE(SUM(CASE WHEN type='income' AND substr(transaction_date,1,7)=? THEN amount ELSE 0 END),0) AS income,
    COALESCE(SUM(CASE WHEN type='expense' AND substr(transaction_date,1,7)=? THEN amount ELSE 0 END),0) AS expense
    FROM transactions WHERE user_id=?`).get(month, month, req.user.id);
  res.json({ month, ...total });
});

app.get('/api/transactions', auth, (req, res) => {
  const { month, category, type, search } = req.query;
  const where = ['user_id = ?'];
  const params = [req.user.id];
  if (month && /^\d{4}-\d{2}$/.test(month)) { where.push("substr(transaction_date,1,7) = ?"); params.push(month); }
  if (category && category.length <= 60) { where.push('category = ?'); params.push(category); }
  if (type && ['income', 'expense'].includes(type)) { where.push('type = ?'); params.push(type); }
  if (search && search.length <= 100) { where.push('(description LIKE ? OR category LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
  const rows = db.prepare(`SELECT id, type, amount, category, transaction_date, description
    FROM transactions WHERE ${where.join(' AND ')} ORDER BY transaction_date DESC, id DESC LIMIT 500`).all(...params);
  res.json({ transactions: rows });
});

app.post('/api/transactions', auth, (req, res) => {
  const error = validateTransaction(req.body);
  if (error) return res.status(400).json({ message: error });
  const { type, amount, category, transaction_date, description = '' } = req.body;
  const result = db.prepare(`INSERT INTO transactions
    (user_id,type,amount,category,transaction_date,description) VALUES (?,?,?,?,?,?)`)
    .run(req.user.id, type, Number(amount), category.trim(), transaction_date, description.trim());
  const transaction = db.prepare('SELECT id,type,amount,category,transaction_date,description FROM transactions WHERE id=? AND user_id=?')
    .get(result.lastInsertRowid, req.user.id);
  res.status(201).json({ transaction });
});

app.put('/api/transactions/:id', auth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ message: 'ID transaksi tidak valid.' });
  const error = validateTransaction(req.body);
  if (error) return res.status(400).json({ message: error });
  const { type, amount, category, transaction_date, description = '' } = req.body;
  const result = db.prepare(`UPDATE transactions SET type=?,amount=?,category=?,transaction_date=?,description=?,updated_at=datetime('now')
    WHERE id=? AND user_id=?`).run(type, Number(amount), category.trim(), transaction_date, description.trim(), id, req.user.id);
  if (!result.changes) return res.status(404).json({ message: 'Transaksi tidak ditemukan.' });
  const transaction = db.prepare('SELECT id,type,amount,category,transaction_date,description FROM transactions WHERE id=? AND user_id=?').get(id, req.user.id);
  res.json({ transaction });
});

app.delete('/api/transactions/:id', auth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ message: 'ID transaksi tidak valid.' });
  const result = db.prepare('DELETE FROM transactions WHERE id=? AND user_id=?').run(id, req.user.id);
  if (!result.changes) return res.status(404).json({ message: 'Transaksi tidak ditemukan.' });
  res.json({ message: 'Transaksi berhasil dihapus.' });
});

app.get('/api/analytics', auth, (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : new Date().toISOString().slice(0, 7);
  const categories = db.prepare(`SELECT category, SUM(amount) AS total FROM transactions
    WHERE user_id=? AND type='expense' AND substr(transaction_date,1,7)=?
    GROUP BY category ORDER BY total DESC`).all(req.user.id, month);
  const monthly = db.prepare(`SELECT substr(transaction_date,1,7) AS month,
    SUM(CASE WHEN type='income' THEN amount ELSE 0 END) AS income,
    SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS expense
    FROM transactions WHERE user_id=? AND transaction_date >= date(?, '-5 months', 'start of month')
    AND transaction_date < date(?, '+1 month', 'start of month')
    GROUP BY substr(transaction_date,1,7) ORDER BY month`)
    .all(req.user.id, month + '-01', month + '-01');
  const byMonth = new Map(monthly.map(row => [row.month, row]));
  const [year, m] = month.split('-').map(Number);
  const sixMonths = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(year, m - 1 - i, 1));
    const key = d.toISOString().slice(0, 7);
    const row = byMonth.get(key) || {};
    sixMonths.push({ month: key, income: row.income || 0, expense: row.expense || 0 });
  }
  res.json({ categories, monthly: sixMonths });
});

app.get('/api/export', auth, (req, res) => {
  const month = req.query.month;
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ message: 'Pilih bulan yang valid.' });
  const rows = db.prepare(`SELECT transaction_date,type,category,amount,description FROM transactions
    WHERE user_id=? AND substr(transaction_date,1,7)=? ORDER BY transaction_date ASC, id ASC`).all(req.user.id, month);
  const csvCell = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
  const csv = ['Tanggal,Jenis,Kategori,Nominal,Catatan', ...rows.map(r =>
    [r.transaction_date, r.type === 'income' ? 'Pemasukan' : 'Pengeluaran', r.category, r.amount, r.description].map(csvCell).join(',')
  )].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="laporan-${month}.csv"`);
  res.send('\uFEFF' + csv);
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'login.html')));
app.listen(PORT, () => console.log(`Personal Finance Tracker berjalan di http://localhost:${PORT}`));
