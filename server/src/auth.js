import jwt from 'jsonwebtoken';
import { db } from './db.js';

const DEV_SECRET = 'bolproof-dev-secret-change-me';
export const JWT_SECRET = process.env.JWT_SECRET || DEV_SECRET;
if (JWT_SECRET === DEV_SECRET && process.env.NODE_ENV === 'production') {
  throw new Error('Set JWT_SECRET before running in production.');
}

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: '30d' });
}

export function publicUser(u) {
  return { id: u.id, name: u.name, phone: u.phone, role: u.role, language: u.language };
}

export function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Login zaroori hai / Please log in' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user) return res.status(401).json({ error: 'User nahi mila / User not found' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Session khatam, dobara login karein / Session expired' });
  }
}

export const requireRole = (role) => (req, res, next) =>
  req.user.role === role ? next() : res.status(403).json({ error: 'Yeh kaam aapke liye nahi hai / Not allowed for your role' });
