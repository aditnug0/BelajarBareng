const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../db');
const { auth, sign, cookieOpts } = require('../middleware/auth');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const strongPw = (p) => typeof p === 'string' && p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
const PW_MSG = 'Password must be at least 8 characters and include a letter and a number.';

// Minimal brute-force guard: 10 login attempts per IP per 15 minutes.
const attempts = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  list.push(now);
  attempts.set(ip, list);
  return list.length > 10;
}

router.post('/register', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const { password } = req.body;
    if (name.length < 2 || name.length > 60) return res.status(400).json({ error: 'Name must be 2–60 characters.' });
    if (!EMAIL.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!strongPw(password)) return res.status(400).json({ error: PW_MSG });
    const [dup] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
    if (dup.length) return res.status(409).json({ error: 'That email is already registered. Try logging in.' });
    const hash = await bcrypt.hash(password, 12);
    await db.query('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [name, email, hash]);
    res.status(201).json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/login', async (req, res, next) => {
  try {
    if (limited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
    const email = String(req.body.email || '').trim().toLowerCase();
    const [rows] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    const ok = rows.length && (await bcrypt.compare(String(req.body.password || ''), rows[0].password_hash));
    if (!ok) return res.status(401).json({ error: 'Email or password is incorrect.' });
    res.cookie('token', sign(rows[0].id), cookieOpts());
    res.json({ user: { id: rows[0].id, name: rows[0].name, email: rows[0].email } });
  } catch (e) { next(e); }
});

router.get('/me', auth, (req, res) => res.json({ user: req.user }));

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

router.put('/profile', auth, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const { currentPassword, newPassword } = req.body;
    if (name.length < 2 || name.length > 60) return res.status(400).json({ error: 'Name must be 2–60 characters.' });
    if (newPassword) {
      if (!strongPw(newPassword)) return res.status(400).json({ error: PW_MSG });
      const [rows] = await db.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
      if (!(await bcrypt.compare(String(currentPassword || ''), rows[0].password_hash)))
        return res.status(400).json({ error: 'Current password is incorrect.' });
      await db.query('UPDATE users SET name = ?, password_hash = ? WHERE id = ?', [name, await bcrypt.hash(newPassword, 12), req.user.id]);
    } else {
      await db.query('UPDATE users SET name = ? WHERE id = ?', [name, req.user.id]);
    }
    res.json({ user: { ...req.user, name } });
  } catch (e) { next(e); }
});


module.exports = router;
