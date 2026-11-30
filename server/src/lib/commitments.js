import { db, logEvent } from '../db.js';
import { summarise, findDiscrepancies } from '../../../shared/ledger.js';

export function getPayments(id) {
  return db.prepare('SELECT * FROM payments WHERE commitment_id = ? ORDER BY COALESCE(paid_on, created_at), id').all(id);
}

export function openResponse(id) {
  return db.prepare('SELECT * FROM responses WHERE commitment_id = ? AND resolved = 0 ORDER BY id DESC LIMIT 1').get(id);
}

// Commitment row + computed money summary + discrepancies (if the employer disagreed).
export function decorate(c) {
  const payments = getPayments(c.id);
  const summary = summarise(c, payments);
  const worker = db.prepare('SELECT id, name, phone FROM users WHERE id = ?').get(c.worker_id);
  const employer = c.employer_id ? db.prepare('SELECT id, name, phone FROM users WHERE id = ?').get(c.employer_id) : null;
  const response = openResponse(c.id);
  const discrepancies = response
    ? findDiscrepancies({ days_worked: c.days_worked, daily_wage: c.daily_wage, amount_paid: summary.paid }, response)
    : [];
  return { ...c, summary, worker, employer, response: response || null, discrepancies };
}

export function loadFull(id) {
  const c = db.prepare('SELECT * FROM commitments WHERE id = ?').get(id);
  if (!c) return null;
  const base = decorate(c);
  const payments = getPayments(id).map((p) => ({
    ...p,
    reporter: p.reported_by ? db.prepare('SELECT name, role FROM users WHERE id = ?').get(p.reported_by) : null,
  }));
  const events = db.prepare(`SELECT e.*, u.name AS actor_name FROM events e
    LEFT JOIN users u ON u.id = e.actor_id WHERE e.commitment_id = ? ORDER BY e.created_at, e.id`).all(id)
    .map((e) => ({ ...e, details: e.details ? JSON.parse(e.details) : null }));
  return { ...base, payments, events };
}

export function canAccess(user, c) {
  return c && (c.worker_id === user.id || (c.employer_id && c.employer_id === user.id));
}

// Move to "settled" once nothing is outstanding; reopen if a correction makes money due again.
export function refreshSettlement(id, user) {
  const c = db.prepare('SELECT * FROM commitments WHERE id = ?').get(id);
  const s = summarise(c, getPayments(id));
  if (s.total > 0 && s.outstanding <= 0 && c.status !== 'settled' && c.status !== 'disputed') {
    db.prepare("UPDATE commitments SET status = 'settled', updated_at = datetime('now') WHERE id = ?").run(id);
    logEvent(id, user, 'settled', { paid: s.paid });
  } else if (c.status === 'settled' && s.outstanding > 0) {
    const status = c.acknowledged_at ? 'acknowledged' : c.employer_id ? 'pending_ack' : 'self_reported';
    db.prepare("UPDATE commitments SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
  }
}
