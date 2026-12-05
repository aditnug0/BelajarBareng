const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');

const CATEGORIES = ['Programming', 'Design', 'Language', 'Music', 'Business', 'Science', 'Other'];
const METHODS = ['online', 'offline', 'hybrid'];


const BASE = `SELECT c.*, u.name AS teacher_name,
  COALESCE(AVG(r.rating), 0) AS avg_rating, COUNT(r.id) AS review_count
  FROM classes c JOIN users u ON u.id = c.teacher_id
  LEFT JOIN reviews r ON r.class_id = c.id`;

const clean = (b) => ({
    title: String(b.title || '').trim(),
    description: String(b.description || '').trim(),
    category: String(b.category || ''),
    method: String(b.method || ''),
    schedule: String(b.schedule || '').trim(),
    location: String(b.location || '').trim().slice(0, 255),
});

function validate(c) {
    if (c.title.length < 3 || c.title.length > 120) return 'Title must be 3–120 characters.';
    if (c.description.length < 10) return 'Description must be at least 10 characters.';
    if (!CATEGORIES.includes(c.category)) return 'Choose a valid category.';
    if (!METHODS.includes(c.method)) return 'Choose a valid method.';
    if (!c.schedule || c.schedule.length > 150) return 'Schedule is required (max 150 characters).';
    return null;
}

const like = (s) => '%' + s.replace(/[\\%_]/g, '\\$&') + '%';

router.use(auth);

router.get('/meta', (req, res) => res.json({ categories: CATEGORIES, methods: METHODS }));
// untuk cari
router.get('/', async (req, res, next) => {
    try {
        const q = String(req.query.q || '').trim().slice(0, 100);
        const category = String(req.query.category || '');
        const where = [], args = [];
        if (q) { where.push('(c.title LIKE ? OR c.description LIKE ?)'); args.push(like(q), like(q)); }
        if (category) { where.push('c.category = ?'); args.push(category); }
        const [rows] = await db.query(
            `${BASE} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} GROUP BY c.id, u.name ORDER BY c.created_at DESC LIMIT 100`, args);
        res.json({ classes: rows });
    } catch (e) { next(e); }
});

router.get('/mine/teaching', async (req, res, next) => {
    try {
        const [rows] = await db.query(`${BASE} WHERE c.teacher_id = ? GROUP BY c.id, u.name ORDER BY c.created_at DESC`, [req.user.id]);
        res.json({ classes: rows });
    } catch (e) { next(e); }
});

router.get('/mine/learning', async (req, res, next) => {
    try {
        const [rows] = await db.query(
            `${BASE} JOIN enrollments e ON e.class_id = c.id AND e.user_id = ? GROUP BY c.id, u.name ORDER BY c.created_at DESC`, [req.user.id]);
        res.json({ classes: rows });
    } catch (e) { next(e); }
});
