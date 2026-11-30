// Demo data so you can try BolProof straight away.  Run: npm run seed
import './env.js';
import bcrypt from 'bcryptjs';
import { db, logEvent } from './db.js';
import { toISODate, addDays } from '../../shared/dates.js';

const PIN = '1234';
const hash = bcrypt.hashSync(PIN, 10);

function upsertUser(name, phone, role) {
  const existing = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  if (existing) return existing;
  const id = db.prepare('INSERT INTO users (name, phone, pin_hash, role) VALUES (?, ?, ?, ?)').run(name, phone, hash, role).lastInsertRowid;
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

const ramesh = upsertUser('Ramesh Kumar', '9000000001', 'worker');
const sunita = upsertUser('Sunita Devi', '9000000003', 'worker');
const sharma = upsertUser('Suresh Sharma', '9000000002', 'employer');

if (db.prepare('SELECT COUNT(*) AS n FROM commitments WHERE worker_id IN (?, ?)').get(ramesh.id, sunita.id).n > 0) {
  console.log('Demo data already present. Delete server/data/bolproof.db to start fresh.');
  process.exit(0);
}

const iso = (offset) => toISODate(addDays(new Date(), offset));

function addCommitment(worker, c, payments = []) {
  const id = db.prepare(`INSERT INTO commitments (worker_id, employer_id, employer_name, employer_phone, work_type, location,
    start_date, days_worked, daily_wage, total_override, promised_date, status, transcript, consent_at, acknowledged_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)`).run(
    worker.id, c.employer_id ?? null, c.employer_name, c.employer_phone ?? null, c.work_type, c.location ?? null,
    c.start_date ?? null, c.days_worked ?? 0, c.daily_wage ?? 0, c.total_override ?? null, c.promised_date ?? null,
    c.status, c.transcript ?? null, c.acknowledged_at ?? null,
  ).lastInsertRowid;
  logEvent(id, worker, 'created', { source: c.transcript ? 'voice' : 'form' });
  for (const p of payments) {
    db.prepare(`INSERT INTO payments (commitment_id, amount, paid_on, note, kind, reported_by, reported_by_role)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, p.amount, p.paid_on ?? null, p.note ?? null, p.kind ?? 'later', p.by.id, p.by.role);
    if (p.kind !== 'initial') logEvent(id, p.by, 'payment_added', { amount: p.amount });
  }
  return id;
}

// 1. The example from the project brief: 12 days at Rs 800, paid for only 5 days. Awaiting employer.
const c1 = addCommitment(ramesh, {
  employer_id: sharma.id, employer_name: 'Sharma Ji', employer_phone: sharma.phone, work_type: 'Construction / निर्माण',
  location: 'Sector 21 site', start_date: iso(-16), days_worked: 12, daily_wage: 800, promised_date: iso(4),
  status: 'pending_ack',
  transcript: 'Maine Sharma ji ke yahan 12 din kaam kiya, 800 rupaye roz pe. Unhone sirf 5 din ka paisa diya. Baaki paisa agle shukravar ko dene ka vaada kiya.',
}, [{ amount: 4000, note: 'Shuruaati bayan mein bataya / From first statement', kind: 'initial', by: ramesh }]);
logEvent(c1, ramesh, 'sent_for_ack', { employerPhone: sharma.phone, registered: true });

// 2. Employer disagrees on days worked -> discrepancy shown to both.
const c2 = addCommitment(ramesh, {
  employer_id: sharma.id, employer_name: 'Sharma Ji', employer_phone: sharma.phone, work_type: 'Construction / निर्माण',
  start_date: iso(-40), days_worked: 10, daily_wage: 750, promised_date: iso(-3), status: 'disputed',
}, [{ amount: 3000, paid_on: iso(-30), note: 'Advance', kind: 'initial', by: ramesh }]);
db.prepare('INSERT INTO responses (commitment_id, employer_id, days_worked, daily_wage, amount_paid, note) VALUES (?, ?, ?, ?, ?, ?)')
  .run(c2, sharma.id, 8, 750, 4500, '2 din kaam nahi hua tha, baarish thi');
logEvent(c2, sharma, 'disputed', { note: '2 din kaam nahi hua tha, baarish thi' });

// 3. Self-reported domestic work, overdue.
addCommitment(sunita, {
  employer_name: 'Gupta Madam', work_type: 'Domestic help / घरेलू काम', total_override: 6000, promised_date: iso(-2),
  status: 'self_reported',
  transcript: 'Gupta madam ke ghar safai ka kaam, mahine ka 6000 tay hua, 3000 mile, baaki 5 tarikh tak',
}, [{ amount: 3000, note: 'Shuruaati bayan mein bataya / From first statement', kind: 'initial', by: sunita }]);

// 4. Acknowledged and fully settled.
const c4 = addCommitment(ramesh, {
  employer_id: sharma.id, employer_name: 'Sharma Ji', employer_phone: sharma.phone, work_type: 'Construction / निर्माण',
  days_worked: 6, daily_wage: 700, status: 'settled', acknowledged_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
}, [{ amount: 2000, kind: 'initial', note: 'Advance', by: ramesh }, { amount: 2200, paid_on: iso(-1), by: sharma }]);
logEvent(c4, sharma, 'acknowledged', { total: 4200 });
logEvent(c4, ramesh, 'settled', { paid: 4200 });

console.log(`Demo data added.
  Worker   (Ramesh): phone 9000000001  PIN ${PIN}
  Worker   (Sunita): phone 9000000003  PIN ${PIN}
  Employer (Sharma): phone 9000000002  PIN ${PIN}`);
