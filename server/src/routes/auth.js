import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db, normalisePhone, logEvent } from '../db.js';
import { signToken, publicUser, requireAuth } from '../auth.js';

const router = Router();

// Simple brute-force protection: 5 wrong PINs for a number locks it for 15 minutes.
const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const attempts = new Map();
function isLocked(phone) {
  const a = attempts.get(phone);
  if (!a) return 0;
  if (a.until && a.until > Date.now()) return Math.ceil((a.until - Date.now()) / 60000);
  if (a.until) attempts.delete(phone);
  return 0;
}
function recordFailure(phone) {
  const a = attempts.get(phone) || { count: 0, until: 0 };
  a.count += 1;
  if (a.count >= MAX_ATTEMPTS) { a.until = Date.now() + LOCK_MS; a.count = 0; }
  attempts.set(phone, a);
}

// Link any commitments that named this phone number as the employer.
function linkEmployer(user) {
  if (user.role !== 'employer') return 0;
  const rows = db.prepare('SELECT id FROM commitments WHERE employer_phone = ? AND employer_id IS NULL').all(user.phone);
  for (const r of rows) {
    db.prepare(`UPDATE commitments SET employer_id = ?,
      status = CASE WHEN status = 'self_reported' THEN 'pending_ack' ELSE status END,
      updated_at = datetime('now') WHERE id = ?`).run(user.id, r.id);
    logEvent(r.id, user, 'employer_linked', { name: user.name });
  }
  return rows.length;
}

router.post('/register', (req, res) => {
  const { name, pin, role, language } = req.body || {};
  const phone = normalisePhone(req.body?.phone);
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Naam likhiye / Name is required' });
  if (phone.length !== 10) return res.status(400).json({ error: '10 ank ka mobile number daaliye / Enter a 10-digit mobile number' });
  if (!/^\d{4,6}$/.test(String(pin || ''))) return res.status(400).json({ error: '4 se 6 ank ka PIN chuniye / PIN must be 4–6 digits' });
  if (!['worker', 'employer'].includes(role)) return res.status(400).json({ error: 'Role chuniye / Choose worker or employer' });
  if (db.prepare('SELECT 1 FROM users WHERE phone = ?').get(phone)) {
    return res.status(409).json({ error: 'Yeh number pehle se registered hai / Number already registered' });
  }
  const pinHash = bcrypt.hashSync(String(pin), 10);
  const info = db.prepare('INSERT INTO users (name, phone, pin_hash, role, language) VALUES (?, ?, ?, ?, ?)')
    .run(String(name).trim(), phone, pinHash, role, language === 'en' ? 'en' : 'hi');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  const linked = linkEmployer(user);
  res.status(201).json({ token: signToken(user), user: publicUser(user), linked });
});

router.post('/login', (req, res) => {
  const phone = normalisePhone(req.body?.phone);
  const locked = isLocked(phone);
  if (locked) {
    return res.status(429).json({ error: `Bahut baar galat PIN. ${locked} minute baad koshish karein / Too many attempts, try again in ${locked} min` });
  }
  const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  if (!user || !bcrypt.compareSync(String(req.body?.pin || ''), user.pin_hash)) {
    recordFailure(phone);
    return res.status(401).json({ error: 'Number ya PIN galat hai / Wrong number or PIN' });
  }
  attempts.delete(phone);
  const linked = linkEmployer(user);
  res.json({ token: signToken(user), user: publicUser(user), linked });
});

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

export default router;
