const jwt = require('jsonwebtoken');
const db = require('../db');

exports.sign = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '7d' });

exports.cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: 7 * 24 * 3600 * 1000,
});

exports.auth = async (req, res, next) => {
  try {
    const token = req.cookies.token;
    if (!token) return res.status(401).json({ error: 'Please log in first.' });
    const { id } = jwt.verify(token, process.env.JWT_SECRET);
    const [rows] = await db.query('SELECT id, name, email, is_verified FROM users WHERE id = ?', [id]);
    if (!rows.length) return res.status(401).json({ error: 'Please log in again.' });
    req.user = rows[0];
    next();
  } catch {
    res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }
};
