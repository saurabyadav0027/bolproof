import { Router } from 'express';
import { db, logEvent, normalisePhone } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { decorate, loadFull, canAccess, refreshSettlement, openResponse, getPayments } from '../lib/commitments.js';
import { summarise } from '../../../shared/ledger.js';
import { today } from '../../../shared/dates.js';

const router = Router();
router.use(requireAuth);

const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};
const isoDate = (v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const bad = (res, msg) => res.status(400).json({ error: msg });

function load(req, res) {
  const c = db.prepare('SELECT * FROM commitments WHERE id = ?').get(Number(req.params.id));
  if (!canAccess(req.user, c)) { res.status(404).json({ error: 'Hisaab nahi mila / Record not found' }); return null; }
  return c;
}

// List: a worker sees their own records, an employer sees records naming them.
router.get('/', (req, res) => {
  const col = req.user.role === 'worker' ? 'worker_id' : 'employer_id';
  const rows = db.prepare(`SELECT * FROM commitments WHERE ${col} = ? ORDER BY updated_at DESC, id DESC`).all(req.user.id);
  res.json({ commitments: rows.map(decorate) });
});

router.get('/:id', (req, res) => {
  const c = load(req, res);
  if (c) res.json({ commitment: loadFull(c.id) });
});

// Worker records a new commitment (from voice or the form). Explicit consent required.
router.post('/', requireRole('worker'), (req, res) => {
  const b = req.body || {};
  if (b.consent !== true) return bad(res, 'Darj karne ke liye sahmati zaroori hai / Consent is required');
  if (b.clientDraftId) {
    const existing = db.prepare('SELECT id FROM commitments WHERE client_draft_id = ? AND worker_id = ?').get(b.clientDraftId, req.user.id);
    if (existing) return res.json({ commitment: loadFull(existing.id), duplicate: true });
  }
  const days = num(b.daysWorked);
  const wage = num(b.dailyWage);
  const totalOverride = num(b.totalOverride);
  const paid = num(b.amountPaid);
  if ([days, wage, totalOverride, paid].some(Number.isNaN)) return bad(res, 'Rakam ya din sahi nahi / Invalid number');
  if (!(days && wage) && !totalOverride) return bad(res, 'Din aur dihadi, ya kul rakam bataiye / Give days and daily wage, or a total');
  const employerName = String(b.employerName || '').trim();
  if (!employerName) return bad(res, 'Maalik ka naam bataiye / Employer name is required');

  const employerPhone = b.employerPhone ? normalisePhone(b.employerPhone) : null;
  if (employerPhone && employerPhone.length !== 10) return bad(res, 'Maalik ka number 10 ank ka hona chahiye / Employer phone must be 10 digits');
  if (employerPhone && employerPhone === req.user.phone) return bad(res, 'Apna hi number maalik ke liye nahi daal sakte / Cannot use your own number');
  const employer = employerPhone
    ? db.prepare("SELECT * FROM users WHERE phone = ? AND role = 'employer'").get(employerPhone)
    : null;

  const tx = db.transaction(() => {
    const info = db.prepare(`INSERT INTO commitments
      (worker_id, employer_id, employer_name, employer_phone, work_type, location, start_date, days_worked, daily_wage,
       total_override, promised_date, status, transcript, notes, client_draft_id, consent_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`).run(
      req.user.id, employer ? employer.id : null, employerName, employerPhone, b.workType || null, b.location || null,
      isoDate(b.startDate), days || 0, wage || 0, totalOverride, isoDate(b.promisedDate),
      employerPhone ? 'pending_ack' : 'self_reported', b.transcript || null, b.notes || null, b.clientDraftId || null,
    );
    const id = info.lastInsertRowid;
    logEvent(id, req.user, 'created', { source: b.transcript ? 'voice' : 'form', offlineDraft: Boolean(b.clientDraftId) });
    if (paid) {
      db.prepare(`INSERT INTO payments (commitment_id, amount, paid_on, note, kind, reported_by, reported_by_role)
        VALUES (?, ?, NULL, ?, 'initial', ?, 'worker')`).run(id, paid, 'Shuruaati bayan mein bataya / From first statement', req.user.id);
    }
    if (employerPhone) logEvent(id, req.user, 'sent_for_ack', { employerPhone, registered: Boolean(employer) });
    return id;
  });
  const id = tx();
  refreshSettlement(id, req.user);
  res.status(201).json({ commitment: loadFull(id) });
});

// Worker corrects their own record. Any change needs fresh acknowledgement from the employer.
router.patch('/:id', requireRole('worker'), (req, res) => {
  const c = load(req, res);
  if (!c) return;
  const b = req.body || {};
  const fields = {
    employer_name: b.employerName !== undefined ? String(b.employerName).trim() : undefined,
    work_type: b.workType,
    location: b.location,
    days_worked: b.daysWorked !== undefined ? num(b.daysWorked) : undefined,
    daily_wage: b.dailyWage !== undefined ? num(b.dailyWage) : undefined,
    total_override: b.totalOverride !== undefined ? num(b.totalOverride) : undefined,
    promised_date: b.promisedDate !== undefined ? isoDate(b.promisedDate) : undefined,
    notes: b.notes,
  };
  if (Object.values(fields).some((v) => typeof v === 'number' && Number.isNaN(v))) return bad(res, 'Rakam ya din sahi nahi / Invalid number');
  if (b.employerPhone !== undefined) {
    const p = b.employerPhone ? normalisePhone(b.employerPhone) : null;
    if (p && p.length !== 10) return bad(res, 'Maalik ka number 10 ank ka hona chahiye / Employer phone must be 10 digits');
    fields.employer_phone = p;
    const emp = p ? db.prepare("SELECT id FROM users WHERE phone = ? AND role = 'employer'").get(p) : null;
    fields.employer_id = emp ? emp.id : null;
  }
  const changes = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    const before = c[k] ?? null;
    if (String(before ?? '') !== String(v ?? '')) changes[k] = { before, after: v };
  }
  if (!Object.keys(changes).length) return res.json({ commitment: loadFull(c.id) });

  const next = { ...c, ...Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.after])) };
  const needsAck = Boolean(next.employer_phone);
  const status = needsAck ? 'pending_ack' : 'self_reported';
  const tx = db.transaction(() => {
    const sets = Object.keys(changes).map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE commitments SET ${sets}, status = @status, acknowledged_at = NULL, updated_at = datetime('now') WHERE id = @id`)
      .run({ ...Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.after])), status, id: c.id });
    db.prepare('UPDATE responses SET resolved = 1 WHERE commitment_id = ? AND resolved = 0').run(c.id);
    logEvent(c.id, req.user, 'corrected', { changes, reason: b.reason || null });
  });
  tx();
  refreshSettlement(c.id, req.user);
  res.json({ commitment: loadFull(c.id) });
});

// Either party records a payment.
router.post('/:id/payments', (req, res) => {
  const c = load(req, res);
  if (!c) return;
  const amount = num(req.body?.amount);
  if (!amount || Number.isNaN(amount)) return bad(res, 'Sahi rakam bataiye / Enter a valid amount');
  db.prepare(`INSERT INTO payments (commitment_id, amount, paid_on, note, kind, reported_by, reported_by_role)
    VALUES (?, ?, ?, ?, 'later', ?, ?)`).run(c.id, amount, isoDate(req.body?.paidOn) || today(),
    req.body?.note || null, req.user.id, req.user.role);
  db.prepare("UPDATE commitments SET updated_at = datetime('now') WHERE id = ?").run(c.id);
  logEvent(c.id, req.user, 'payment_added', { amount, note: req.body?.note || null });
  refreshSettlement(c.id, req.user);
  res.status(201).json({ commitment: loadFull(c.id) });
});

// Employer agrees with the worker's figures.
router.post('/:id/acknowledge', requireRole('employer'), (req, res) => {
  const c = load(req, res);
  if (!c) return;
  if (req.body?.consent !== true) return bad(res, 'Pushti ke liye sahmati zaroori hai / Consent is required');
  if (!['pending_ack', 'disputed'].includes(c.status)) return bad(res, 'Is hisaab ko abhi pushti ki zaroorat nahi / Nothing to acknowledge');
  const s = summarise(c, getPayments(c.id));
  db.transaction(() => {
    db.prepare("UPDATE commitments SET status = 'acknowledged', acknowledged_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(c.id);
    db.prepare('UPDATE responses SET resolved = 1 WHERE commitment_id = ? AND resolved = 0').run(c.id);
    logEvent(c.id, req.user, 'acknowledged', { total: s.total, paid: s.paid, outstanding: s.outstanding });
  })();
  refreshSettlement(c.id, req.user);
  res.json({ commitment: loadFull(c.id) });
});

// Employer disagrees and gives their own figures. The system shows both — it does not take sides.
router.post('/:id/dispute', requireRole('employer'), (req, res) => {
  const c = load(req, res);
  if (!c) return;
  const b = req.body || {};
  const days = num(b.daysWorked);
  const wage = num(b.dailyWage);
  const paid = num(b.amountPaid);
  if ([days, wage, paid].some(Number.isNaN)) return bad(res, 'Rakam ya din sahi nahi / Invalid number');
  if (days == null && wage == null && paid == null) return bad(res, 'Apne hisaab ke aankde bataiye / Give your figures');
  const tx = db.transaction(() => {
    db.prepare('UPDATE responses SET resolved = 1 WHERE commitment_id = ? AND resolved = 0').run(c.id);
    db.prepare('INSERT INTO responses (commitment_id, employer_id, days_worked, daily_wage, amount_paid, note) VALUES (?, ?, ?, ?, ?, ?)')
      .run(c.id, req.user.id, days ?? c.days_worked, wage ?? c.daily_wage, paid, b.note || null);
    db.prepare("UPDATE commitments SET status = 'disputed', acknowledged_at = NULL, updated_at = datetime('now') WHERE id = ?").run(c.id);
  });
  tx();
  const full = loadFull(c.id);
  logEvent(c.id, req.user, 'disputed', { discrepancies: full.discrepancies, note: b.note || null });
  res.json({ commitment: loadFull(c.id) });
});

// Worker accepts the employer's version: figures are updated and the record becomes mutually acknowledged.
router.post('/:id/accept-employer-version', requireRole('worker'), (req, res) => {
  const c = load(req, res);
  if (!c) return;
  const r = openResponse(c.id);
  if (!r) return bad(res, 'Maalik ka koi alag hisaab nahi hai / No employer version to accept');
  const tx = db.transaction(() => {
    db.prepare(`UPDATE commitments SET days_worked = ?, daily_wage = ?, total_override = NULL, status = 'acknowledged',
      acknowledged_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(r.days_worked, r.daily_wage, c.id);
    const paidNow = getPayments(c.id).reduce((s, p) => s + p.amount, 0);
    if (r.amount_paid != null && r.amount_paid > paidNow) {
      db.prepare(`INSERT INTO payments (commitment_id, amount, note, kind, reported_by, reported_by_role)
        VALUES (?, ?, ?, 'adjustment', ?, 'worker')`).run(c.id, r.amount_paid - paidNow,
        'Maalik ke hisaab se milaan / Adjusted to employer figure', req.user.id);
    }
    db.prepare('UPDATE responses SET resolved = 1 WHERE id = ?').run(r.id);
    logEvent(c.id, req.user, 'accepted_employer_version', { days_worked: r.days_worked, daily_wage: r.daily_wage, amount_paid: r.amount_paid });
  });
  tx();
  refreshSettlement(c.id, req.user);
  res.json({ commitment: loadFull(c.id) });
});

// Either side adds a clarification message to the record's history.
router.post('/:id/clarify', (req, res) => {
  const c = load(req, res);
  if (!c) return;
  const message = String(req.body?.message || '').trim();
  if (!message) return bad(res, 'Kuch likhiye ya boliye / Message is empty');
  logEvent(c.id, req.user, 'clarification', { message: message.slice(0, 1000) });
  db.prepare("UPDATE commitments SET updated_at = datetime('now') WHERE id = ?").run(c.id);
  res.status(201).json({ commitment: loadFull(c.id) });
});

export default router;
