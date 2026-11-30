// Dates are handled as local calendar days (YYYY-MM-DD), not UTC.
// Using toISOString() would give "yesterday" in India before 5:30 am.
export function toISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(base, n) {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return d;
}

export const today = () => toISODate(new Date());
