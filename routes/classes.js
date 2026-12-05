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
// cari kelas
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

router.param('id', async (req, res, next, raw) => {
    try {
        const id = Number(raw);
        if (!Number.isInteger(id)) return res.status(404).json({ error: 'Class not found.' });
        const [rows] = await db.query(`${BASE} WHERE c.id = ? GROUP BY c.id, u.name`, [id]);
        if (!rows.length) return res.status(404).json({ error: 'Class not found.' });
        req.cls = rows[0];
        next();
    } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
    try {
        const id = req.cls.id;
        const [reviews] = await db.query(
            `SELECT r.rating, r.comment, r.created_at, u.name FROM reviews r JOIN users u ON u.id = r.user_id
       WHERE r.class_id = ? ORDER BY r.created_at DESC`, [id]);
        const [enr] = await db.query('SELECT id FROM enrollments WHERE class_id = ? AND user_id = ?', [id, req.user.id]);
        const [[cnt]] = await db.query('SELECT COUNT(*) AS n FROM enrollments WHERE class_id = ?', [id]);
        const [mine] = await db.query('SELECT rating, comment FROM reviews WHERE class_id = ? AND user_id = ?', [id, req.user.id]);
        res.json({
            class: req.cls, reviews, isOwner: req.cls.teacher_id === req.user.id, enrolled: enr.length > 0,
            enrollCount: cnt.n, myReview: mine[0] || null
        });
    } catch (e) { next(e); }
});

router.post('/', async (req, res, next) => {
    try {
        if (!req.user.is_verified) return res.status(403).json({ error: 'Only verified users can create classes.' });
        const c = clean(req.body);
        const err = validate(c);
        if (err) return res.status(400).json({ error: err });
        const [r] = await db.query(
            'INSERT INTO classes (teacher_id, title, description, category, method, schedule, location) VALUES (?,?,?,?,?,?,?)',
            [req.user.id, c.title, c.description, c.category, c.method, c.schedule, c.location]);
        res.status(201).json({ id: r.insertId });
    } catch (e) { next(e); }
});


const ownerOnly = (req, res, next) =>
    req.cls.teacher_id === req.user.id ? next() : res.status(403).json({ error: 'Only the class creator can do this.' });

router.put('/:id', ownerOnly, async (req, res, next) => {
    try {
        const c = clean(req.body);
        const err = validate(c);
        if (err) return res.status(400).json({ error: err });
        await db.query('UPDATE classes SET title=?, description=?, category=?, method=?, schedule=?, location=? WHERE id=?',
            [c.title, c.description, c.category, c.method, c.schedule, c.location, req.cls.id]);
        res.json({ ok: true });
    } catch (e) { next(e); }
});

router.delete('/:id', ownerOnly, async (req, res, next) => {
    try {
        await db.query('DELETE FROM classes WHERE id = ?', [req.cls.id]);
        res.json({ ok: true });
    } catch (e) { next(e); }
});

router.post('/:id/enroll', async (req, res, next) => {
    try {
        if (req.cls.teacher_id === req.user.id) return res.status(400).json({ error: 'You cannot enroll in your own class.' });
        await db.query('INSERT INTO enrollments (class_id, user_id) VALUES (?, ?)', [req.cls.id, req.user.id]);
        res.status(201).json({ ok: true });
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'You are already enrolled in this class.' });
        next(e);
    }
});

router.delete('/:id/enroll', async (req, res, next) => {
    try {
        await db.query('DELETE FROM enrollments WHERE class_id = ? AND user_id = ?', [req.cls.id, req.user.id]);
        res.json({ ok: true });
    } catch (e) { next(e); }
});

router.post('/:id/reviews', async (req, res, next) => {
    try {
        const rating = Number(req.body.rating);
        const comment = String(req.body.comment || '').trim();
        if (req.cls.teacher_id === req.user.id) return res.status(400).json({ error: 'You cannot review your own class.' });
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ error: 'Pick a rating from 1 to 5 stars.' });
        if (comment.length > 500) return res.status(400).json({ error: 'Comment must be 500 characters or fewer.' });
        const [enr] = await db.query('SELECT id FROM enrollments WHERE class_id = ? AND user_id = ?', [req.cls.id, req.user.id]);
        if (!enr.length) return res.status(403).json({ error: 'Enroll in this class before reviewing it.' });
        await db.query(
            'INSERT INTO reviews (class_id, user_id, rating, comment) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE rating=VALUES(rating), comment=VALUES(comment)',
            [req.cls.id, req.user.id, rating, comment]);
        res.status(201).json({ ok: true });
    } catch (e) { next(e); }
});

router.post('/:id/reports', async (req, res, next) => {
    try {
        const reason = String(req.body.reason || '').trim();
        if (req.cls.teacher_id === req.user.id) return res.status(400).json({ error: 'You cannot report your own class.' });
        if (reason.length < 10 || reason.length > 500) return res.status(400).json({ error: 'Describe the problem in 10–500 characters.' });
        await db.query('INSERT INTO reports (class_id, reporter_id, reason) VALUES (?,?,?)', [req.cls.id, req.user.id, reason]);
        res.status(201).json({ ok: true });
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'You have already reported this class.' });
        next(e);
    }
});

module.exports = router;