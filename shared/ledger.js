// Shared money maths for a commitment, used by server and client.
import { today as localToday } from './dates.js';

export const STATUS = {
  self_reported: { hi: 'खुद दर्ज किया', en: 'Self-reported', tone: 'neutral',
    help: 'सिर्फ़ मज़दूर ने दर्ज किया है। मालिक ने अभी पुष्टि नहीं की। / Recorded by the worker only.' },
  pending_ack: { hi: 'मालिक की पुष्टि बाकी', en: 'Awaiting employer', tone: 'warn',
    help: 'मालिक को देखने और मानने के लिए भेजा गया है। / Sent to the employer to review.' },
  acknowledged: { hi: 'दोनों ने माना', en: 'Mutually acknowledged', tone: 'good',
    help: 'मज़दूर और मालिक दोनों ने यही हिसाब माना है। / Both parties agreed to these figures.' },
  disputed: { hi: 'हिसाब में फ़र्क', en: 'Discrepancy', tone: 'bad',
    help: 'दोनों के आंकड़े अलग हैं। स्पष्ट करें या सुधारें। / Figures differ — clarify or correct.' },
  settled: { hi: 'पूरा भुगतान', en: 'Settled', tone: 'good',
    help: 'पूरा पैसा मिल गया। / Fully paid.' },
};

export function totalDue(c) {
  if (c.total_override != null && c.total_override !== '') return Number(c.total_override);
  return Number(c.days_worked || 0) * Number(c.daily_wage || 0);
}

export function summarise(c, payments = []) {
  const total = totalDue(c);
  const paid = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const outstanding = Math.max(total - paid, 0);
  const overpaid = Math.max(paid - total, 0);
  const today = localToday();
  const overdue = outstanding > 0 && c.promised_date && c.promised_date < today;
  return { total, paid, outstanding, overpaid, overdue: Boolean(overdue) };
}

const FIELD_LABELS = {
  days_worked: { hi: 'काम के दिन', en: 'Days worked' },
  daily_wage: { hi: 'दिहाड़ी', en: 'Daily wage' },
  amount_paid: { hi: 'दिया गया पैसा', en: 'Amount paid' },
};

// Compare the worker's record with the employer's version, field by field.
export function findDiscrepancies(workerSide, employerSide) {
  const out = [];
  for (const field of Object.keys(FIELD_LABELS)) {
    const w = workerSide[field];
    const e = employerSide[field];
    if (e == null || e === '') continue;
    if (Math.abs(Number(w || 0) - Number(e)) > 0.5) {
      out.push({ field, label: FIELD_LABELS[field], worker: Number(w || 0), employer: Number(e) });
    }
  }
  return out;
}

export function formatINR(n) {
  const v = Number(n || 0);
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
