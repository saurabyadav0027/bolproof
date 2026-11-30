// Understand spoken questions like "Mera kitna paisa baaki hai?" and answer
// them from the worker's (or employer's) own records.

import { normaliseText, nfc } from './numbers.js';
import { formatINR } from './ledger.js';

const has = (t, list) => list.some((w) => new RegExp(`(^|[^a-z\\u0900-\\u0963\\u0966-\\u097f])${nfc(w)}($|[^a-z\\u0900-\\u0963\\u0966-\\u097f])`).test(t));

export function detectIntent(question) {
  const t = normaliseText(question);
  if (has(t, ['kab', 'kabtak', 'when', 'कब', 'date', 'tarikh', 'तारीख'])) return 'due';
  if (has(t, ['baaki', 'baki', 'bakaya', 'pending', 'outstanding', 'lena', 'lene', 'owe', 'owed', 'due', 'udhaar',
    'बाकी', 'बाक़ी', 'बकाया', 'लेना', 'उधार', 'dena', 'देना'])) return 'outstanding';
  if (has(t, ['mila', 'mile', 'mili', 'received', 'paid', 'aaya', 'मिला', 'मिले', 'मिली', 'आया', 'diya', 'दिया'])) return 'received';
  if (has(t, ['din', 'days', 'दिन']) && has(t, ['kitne', 'kitna', 'how', 'कितने', 'कितना'])) return 'days';
  return 'summary';
}

// Narrow to one employer/worker if the question names them.
export function filterByName(question, rows, nameField) {
  const t = normaliseText(question);
  const matches = rows.filter((r) => {
    const name = nfc(String(r[nameField] || '').toLowerCase());
    const parts = name.split(/\s+/).filter((p) => p.length > 2 && !['ji', 'जी', 'sahab', 'साहब'].includes(p));
    return parts.some((p) => t.includes(p));
  });
  return matches.length ? matches : null;
}

/**
 * rows: [{ name, total, paid, outstanding, days, promised_date }]
 * role: 'worker' | 'employer'
 */
export function answerQuestion(question, rows, role = 'worker') {
  const intent = detectIntent(question);
  const filtered = filterByName(question, rows, 'name');
  const list = filtered || rows;
  const scope = filtered ? filtered.map((r) => r.name).join(', ') : null;
  const sum = (k) => list.reduce((s, r) => s + Number(r[k] || 0), 0);
  const owe = role === 'employer';

  if (!rows.length) {
    return { intent, hi: 'अभी कोई हिसाब दर्ज नहीं है।', en: 'No records yet.', items: [] };
  }

  if (intent === 'outstanding') {
    const total = sum('outstanding');
    const items = list.filter((r) => r.outstanding > 0);
    const byName = new Map();
    for (const r of items) byName.set(r.name, (byName.get(r.name) || 0) + r.outstanding);
    const breakdown = [...byName].map(([n, v]) => `${n}: ${v} रुपये`).join(', ');
    return {
      intent,
      hi: total > 0
        ? `${owe ? 'आपको' : 'आपका'} ${scope ? scope + ' ' + (owe ? 'को' : 'से') + ' ' : 'कुल '}${total} रुपये ${owe ? 'देने बाकी हैं' : 'बाकी है'}।${byName.size > 1 ? ' ' + breakdown : ''}`
        : `${owe ? 'आपको कोई पैसा देना' : 'आपका कोई पैसा'} बाकी नहीं है।`,
      en: total > 0 ? `${owe ? 'You still owe' : 'You are owed'} ${formatINR(total)}${scope ? ` (${scope})` : ''}.` : 'Nothing is outstanding.',
      amount: total,
      items,
    };
  }
  if (intent === 'received') {
    const total = sum('paid');
    return {
      intent,
      hi: `${owe ? 'आपने' : 'आपको'} ${scope ? scope + ' ' + (owe ? 'को' : 'से') + ' ' : 'अब तक कुल '}${total} रुपये ${owe ? 'दिए हैं' : 'मिले हैं'}।`,
      en: `${owe ? 'You have paid' : 'You have received'} ${formatINR(total)}${scope ? ` (${scope})` : ''} so far.`,
      amount: total,
      items: list,
    };
  }
  if (intent === 'days') {
    const total = sum('days');
    return {
      intent,
      hi: `${scope ? scope + ' के यहाँ ' : 'कुल '}${total} दिन का काम दर्ज है।`,
      en: `${total} days of work recorded${scope ? ` (${scope})` : ''}.`,
      amount: total,
      items: list,
    };
  }
  if (intent === 'due') {
    const pending = list.filter((r) => r.outstanding > 0 && r.promised_date).sort((a, b) => a.promised_date.localeCompare(b.promised_date));
    if (!pending.length) {
      return { intent, hi: 'किसी भुगतान की तारीख दर्ज नहीं है।', en: 'No promised payment dates recorded.', items: [] };
    }
    const first = pending[0];
    const d = new Date(first.promised_date + 'T00:00:00');
    const dateHi = d.toLocaleDateString('hi-IN', { day: 'numeric', month: 'long' });
    const dateEn = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    return {
      intent,
      hi: `${first.name} ${owe ? 'को' : 'ने'} ${first.outstanding} रुपये ${dateHi} ${owe ? 'तक देने का वादा है' : 'तक देने का वादा किया है'}।`,
      en: `${first.name}: ${formatINR(first.outstanding)} promised by ${dateEn}.`,
      items: pending,
    };
  }
  const out = sum('outstanding');
  const paid = sum('paid');
  return {
    intent,
    hi: `कुल ${list.length} हिसाब। ${owe ? 'दिए' : 'मिले'}: ${paid} रुपये। बाकी: ${out} रुपये।`,
    en: `${list.length} records. ${owe ? 'Paid' : 'Received'}: ${formatINR(paid)}. Outstanding: ${formatINR(out)}.`,
    items: list,
  };
}
