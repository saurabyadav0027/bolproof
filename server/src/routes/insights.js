import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';
import { decorate } from '../lib/commitments.js';
import { answerQuestion } from '../../../shared/query.js';
import { toISODate, addDays } from '../../../shared/dates.js';

const router = Router();
router.use(requireAuth);

function myCommitments(user) {
  const col = user.role === 'worker' ? 'worker_id' : 'employer_id';
  return db.prepare(`SELECT * FROM commitments WHERE ${col} = ?`).all(user.id).map(decorate);
}

// "Mera kitna paisa baaki hai?" -> answer from the user's own records.
router.post('/ask', (req, res) => {
  const question = String(req.body?.question || '').trim();
  if (!question) return res.status(400).json({ error: 'Sawaal boliye ya likhiye / Ask a question' });
  const rows = myCommitments(req.user).map((c) => ({
    id: c.id,
    name: req.user.role === 'worker' ? c.employer_name : c.worker?.name,
    total: c.summary.total,
    paid: c.summary.paid,
    outstanding: c.summary.outstanding,
    days: c.days_worked,
    promised_date: c.promised_date,
  }));
  res.json({ question, ...answerQuestion(question, rows, req.user.role) });
});

// Payments that are overdue or due within the next 3 days.
router.get('/reminders', (req, res) => {
  const soon = toISODate(addDays(new Date(), 3));
  const reminders = myCommitments(req.user)
    .filter((c) => c.summary.outstanding > 0 && c.promised_date && c.promised_date <= soon)
    .map((c) => ({
      id: c.id,
      name: req.user.role === 'worker' ? c.employer_name : c.worker?.name,
      phone: req.user.role === 'worker' ? c.employer_phone : c.worker?.phone,
      outstanding: c.summary.outstanding,
      promised_date: c.promised_date,
      overdue: c.summary.overdue,
    }))
    .sort((a, b) => a.promised_date.localeCompare(b.promised_date));
  res.json({ reminders });
});

// Pilot impact indicators (aggregate, no personal data).
router.get('/impact', (_req, res) => {
  const one = (sql, ...p) => Object.values(db.prepare(sql).get(...p))[0] || 0;
  const commitments = db.prepare('SELECT * FROM commitments').all().map(decorate);
  const eligible = commitments.filter((c) => c.employer_phone).length;
  const acknowledged = commitments.filter((c) => c.acknowledged_at).length;
  const metrics = {
    workers: one("SELECT COUNT(*) FROM users WHERE role = 'worker'"),
    employers: one("SELECT COUNT(*) FROM users WHERE role = 'employer'"),
    commitments: commitments.length,
    eligibleForAck: eligible,
    acknowledged,
    ackRate: eligible ? Math.round((acknowledged / eligible) * 100) : 0,
    discrepanciesRaised: one("SELECT COUNT(*) FROM events WHERE type = 'disputed'"),
    discrepanciesResolved: one('SELECT COUNT(*) FROM responses WHERE resolved = 1'),
    settled: commitments.filter((c) => c.status === 'settled').length,
    wagesDocumented: commitments.reduce((s, c) => s + c.summary.total, 0),
    wagesRecovered: one("SELECT COALESCE(SUM(amount), 0) FROM payments WHERE kind = 'later'"),
    outstanding: commitments.reduce((s, c) => s + c.summary.outstanding, 0),
    overdue: commitments.filter((c) => c.summary.overdue).length,
    returningWorkers: one('SELECT COUNT(*) FROM (SELECT worker_id FROM commitments GROUP BY worker_id HAVING COUNT(*) > 1)'),
    voiceRecorded: commitments.filter((c) => c.transcript).length,
  };
  const targets = { workers: 1000, employers: 200, commitments: 500, ackRate: 70 };
  res.json({ metrics, targets });
});

export default router;
